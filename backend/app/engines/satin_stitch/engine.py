"""Validate a single satin column and emit an atomic absolute STITCH fragment."""

from itertools import pairwise
from math import ceil, fsum, isfinite, ulp

from pydantic import TypeAdapter, ValidationError

from app.domain.common import Revision
from app.domain.design import EmbroideryObject
from app.domain.geometry import JOIN_TOLERANCE_MM, Point2D, SatinColumn
from app.domain.parameters import SatinStitchParameters
from app.domain.plan import Stitch
from app.engines.running_stitch.models import Severity, Status
from app.engines.underlay import has_underlay
from app.geometry import AccuracyError, GeometryError, LimitError
from app.geometry import _geos as geo
from app.geometry.bounds import from_points
from app.geometry.precision import MAX_POINTS, finite
from app.geometry.primitives import distance, lerp

from .column import Correspondence, Section, _check_cells, prepare
from .models import (
    DEFAULTS,
    Failure,
    SatinDiagnostic,
    SatinOptions,
    SatinStatistics,
    SatinStitchResult,
)
from .sampling import Grid, needle, offset, sample
from .underlay import check_layers, generate_underlay

_REVISION = TypeAdapter(Revision)


def _ribbon(
    sections: tuple[Section, ...] | list[Section], closed: bool, compensated: bool
) -> geo.sh.Polygon:
    left = [geo.xy(s.left) for s in sections]
    right = [geo.xy(s.right) for s in sections]
    if closed:
        if geo.sh.Polygon(left).area < geo.sh.Polygon(right).area:
            left, right = right, left
        shape = geo.sh.Polygon(left, [right])
    else:
        shape = geo.sh.Polygon(left + right[::-1])
    if not shape.is_valid or not shape.area:
        raise Failure(
            "INVALID_COMPENSATION" if compensated else "INVALID_SATIN_GEOMETRY",
            "Invalid column boundary. Check caps and guides or reduce compensation",
        )
    return shape


def _check_traversal(shape: geo.sh.Polygon, points: list[Point2D], compensated: bool) -> None:
    line = geo.sh.LineString(list(map(geo.xy, points)))
    if not line.is_simple:
        raise Failure(
            "INVALID_COMPENSATION" if compensated else "UNSUPPORTED_CORNER",
            "Crossing movements. Add guides or separate the turn",
        )
    geo.sh.prepare(shape)
    if shape.covers(line):
        return
    # Allow endpoint roundoff at a slanted edge, independently of curve tolerance.
    margin = min(JOIN_TOLERANCE_MM, 32 * max(ulp(x) for x in shape.bounds))
    if margin and shape.buffer(margin, join_style="mitre").covers(line):
        return
    raise Failure(
        "STITCH_OUTSIDE_COLUMN", "A movement leaves the ribbon. Reduce spacing or add guides"
    )


@geo.guarded
def _positions(
    path: Correspondence, grid: Grid, opts: SatinOptions, amount: float
) -> list[Point2D]:
    points = [s.point for s in grid.samples]
    source = _ribbon(path.sections, path.closed, False)
    _check_traversal(source, points, False)
    shape = source
    if amount:
        if path.minimum_width_mm + 2 * amount <= JOIN_TOLERANCE_MM:
            raise Failure("INVALID_COMPENSATION", "Contraction collapses a cross-section")
        stations = set(path.cumulative)
        stations.update(s.along for s in grid.samples)
        if len(stations) > MAX_POINTS:
            raise LimitError("Compensated boundary exceeds vertex limit")
        adjusted = {s: offset(path.at(s), amount) for s in sorted(stations)}
        sections = list(adjusted.values())
        try:
            _check_cells(sections, path.closed, False)
        except Failure as exc:
            raise Failure(
                "INVALID_COMPENSATION", "Compensation folds a turn. Reduce its magnitude"
            ) from exc
        shape = _ribbon(sections, path.closed, True)
        points = [
            needle(adjusted[s.along], s.side, i in grid.retracted, opts.retraction_fraction)
            for i, s in enumerate(grid.samples)
        ]
    elif grid.retracted:
        for i in grid.retracted:
            hit = grid.samples[i]
            points[i] = needle(path.at(hit.along), hit.side, True, opts.retraction_fraction)
    if amount or grid.retracted:
        _check_traversal(shape, points, bool(amount))
    if path.closed and points[0] != points[-1]:
        raise Failure("INVALID_SEAM", "Seam failed to close")
    return points


def _emit(
    points: list[Point2D],
    grid: Grid,
    params: SatinStitchParameters,
    opts: SatinOptions,
    diagnostics: list[SatinDiagnostic],
    obj: str | None,
) -> tuple[tuple[Stitch, ...], list[float]]:
    commands = []
    lengths = []
    limit = (
        params.split.maximum_piece_length_mm
        if params.split
        else params.maximum_stitch_length_mm
    )
    for i, (a, b) in enumerate(pairwise(points)):
        length = distance(a, b)
        hit = grid.samples[i + 1]
        if length > limit and not params.split:
            raise Failure(
                "SPLIT_SATIN_REQUIRED",
                "Enable splitting or adjust the maximum",
                rail=hit.side,
                along=hit.along,
                index=len(commands),
                measured=length,
                constraint=limit,
            )
        ratio = length / limit
        if not isfinite(ratio) or ratio > opts.maximum_generated_stitches - len(commands):
            raise LimitError("Split movements exceed the command budget")
        count = max(1, ceil(ratio))
        # A common internal displacement changes only the first and last pieces.
        shift = 0.0
        if count > 1 and opts.split_strategy == "STAGGERED":
            # Alternation already reverses the physical sign on each crossing.
            shift = min(0.2, max(0.0, (limit / (length / count) - 1) * 0.5))
        last = a
        for j in range(1, count + 1):
            target = b if j == count else lerp(a, b, (j + shift) / count)
            actual = distance(last, target)
            if not actual or actual > limit:
                raise Failure(
                    "NUMERICAL_PRECISION_LIMIT" if not actual else "MAXIMUM_LENGTH_EXCEEDED",
                    "Unrepresentable split. Adjust the piece limit",
                    index=len(commands),
                    measured=actual,
                    constraint=limit,
                    along=hit.along,
                )
            if actual < opts.minimum_preferred_stitch_length_mm:
                diagnostics.append(
                    SatinDiagnostic(
                        "SHORT_STITCH",
                        Severity.WARNING,
                        "Movement below preference. Inspect local width or split settings",
                        obj,
                        len(commands),
                        actual,
                        opts.minimum_preferred_stitch_length_mm,
                        hit.side,
                        hit.along,
                    )
                )
            commands.append(Stitch(target=target))
            lengths.append(actual)
            last = target
    return tuple(commands), lengths


def _quality(
    path: Correspondence, grid: Grid, pitch: float, opts: SatinOptions, obj: str | None
) -> list[SatinDiagnostic]:
    diagnostics = []
    if path.right_reversed:
        diagnostics.append(
            SatinDiagnostic(
                "RIGHT_RAIL_REVERSED",
                Severity.INFO,
                "Aligned right rail with left traversal",
                obj,
                rail="RIGHT",
            )
        )
    lower, upper = pitch * opts.minimum_pitch_ratio, pitch * opts.maximum_pitch_ratio
    rounding = 32 * max(ulp(path.sections[-1].left_mm), ulp(path.sections[-1].right_mm))
    for side, raw in grid.pitch.items():
        if raw is None:
            continue
        edge = grid.edge_pitch[side]
        if raw.minimum_mm + rounding < lower:
            diagnostics.append(
                SatinDiagnostic(
                    "INNER_RAIL_CONGESTION",
                    Severity.WARNING,
                    "Closely spaced penetrations. Inspect edge pitch and short stitch control",
                    obj,
                    measured_mm=raw.minimum_mm,
                    constraint_mm=lower,
                    rail=side,
                )
            )
        if edge.maximum_mm > upper + rounding:
            diagnostics.append(
                SatinDiagnostic(
                    "OUTER_RAIL_SPACING_EXCEEDED",
                    Severity.WARNING,
                    "Full edge penetrations are sparse. Reduce pitch or retraction",
                    obj,
                    measured_mm=edge.maximum_mm,
                    constraint_mm=upper,
                    rail=side,
                )
            )
    conflict = next(
        (
            path.cumulative[i]
            for i, (a, b) in enumerate(pairwise(path.sections))
            if max(b.left_mm - a.left_mm, b.right_mm - a.right_mm) * opts.minimum_pitch_ratio
            > min(b.left_mm - a.left_mm, b.right_mm - a.right_mm) * opts.maximum_pitch_ratio
            + rounding
        ),
        None,
    )
    if conflict is not None or (
        any(v and v.minimum_mm + rounding < lower for v in grid.edge_pitch.values())
        and any(v and v.maximum_mm > upper + rounding for v in grid.edge_pitch.values())
    ):
        diagnostics.append(
            SatinDiagnostic(
                "DENSITY_CONFLICT",
                Severity.WARNING,
                "Inner and outer spacing limits conflict. Adjust guides or divide the turn",
                obj,
                along_mm=conflict,
            )
        )
    if path.minimum_width_mm < opts.minimum_preferred_stitch_length_mm:
        diagnostics.append(
            SatinDiagnostic(
                "NARROW_COLUMN",
                Severity.WARNING,
                "Source width below the movement preference. Review taper",
                obj,
                measured_mm=path.minimum_width_mm,
                constraint_mm=opts.minimum_preferred_stitch_length_mm,
            )
        )
    return diagnostics


def generate(
    source: SatinColumn | EmbroideryObject,
    parameters: SatinStitchParameters | None = None,
    *,
    options: SatinOptions = DEFAULTS,
    entry: Point2D | None = None,
    exit_point: Point2D | None = None,
    source_revision: int | None = None,
) -> SatinStitchResult:
    """Generate alternating satin movements, optional split pieces and separate underlay."""
    obj = source.id if isinstance(source, EmbroideryObject) else None
    thread = source.thread_id if isinstance(source, EmbroideryObject) else None
    effective = None
    stage = "INVALID_PARAMETERS"
    try:
        options = SatinOptions.model_validate(options)
        if source_revision is not None:
            source_revision = _REVISION.validate_python(source_revision)
        if isinstance(source, EmbroideryObject):
            if parameters is not None or entry is not None or exit_point is not None:
                raise Failure(stage, "Use the object's settings and placement hints")
            record = EmbroideryObject.model_validate(source)
            source, parameters, entry, exit_point = (
                record.geometry,
                record.parameters,
                record.entry,
                record.exit,
            )
        if not isinstance(parameters, SatinStitchParameters):
            raise Failure(stage, "Supply SATIN parameters")
        effective = SatinStitchParameters.model_validate(parameters)
        p = effective
        check_layers(p)
        if options.minimum_preferred_stitch_length_mm > (
            p.split.maximum_piece_length_mm if p.split else p.maximum_stitch_length_mm
        ):
            raise Failure(stage, "Minimum exceeds the effective piece limit")
        if not p.split and options.split_strategy == "STAGGERED":
            raise Failure(stage, "Staggering requires split settings")
        pitch = finite(p.spacing_mm * (2 if options.spacing_convention == "PASS" else 1))
        finite(pitch * options.maximum_pitch_ratio)
        stage = "ENTRY_EXIT_CONFLICT"
        if entry is not None:
            entry = Point2D.model_validate(entry)
        if exit_point is not None:
            exit_point = Point2D.model_validate(exit_point)
        stage = "INVALID_SATIN_GEOMETRY"
        if not isinstance(source, SatinColumn):
            raise Failure(stage, "Supply two rails in a SatinColumn")
        path = prepare(source, options)
        amount = p.pull_compensation_mm
        stage = "NUMERICAL_PRECISION_LIMIT"
        grid = sample(path, pitch, options, amount, exit_point)
        points = _positions(path, grid, options, amount)
        if (entry is not None and not entry.coincides(points[0])) or (
            exit_point is not None and not exit_point.coincides(points[-1])
        ):
            raise Failure("ENTRY_EXIT_CONFLICT", "Adjust direction, starting rail or seam")
        diagnostics = _quality(path, grid, pitch, options, obj)
        commands, lengths = _emit(points, grid, p, options, diagnostics, obj)
        underlay_start, underlay = None, ()
        if has_underlay(p.underlay):
            underlay_start, underlay, issues = generate_underlay(
                path,
                _ribbon(path.sections, path.closed, False),
                p,
                options,
                grid.samples[0].side,
                points[0],
                options.maximum_generated_stitches - len(commands),
                obj,
            )
            diagnostics.extend(issues)
        warnings = sum(d.severity == Severity.WARNING for d in diagnostics)
        widths = [s.width_mm for s in path.sections]
        # Simpson integration captures width changes inside oblique cells.
        average = fsum(
            (a + 4 * path.at(x + (y - x) / 2).width_mm + b) / 6 * ((y - x) / path.length_mm)
            for (a, b), (x, y) in zip(pairwise(widths), pairwise(path.cumulative), strict=True)
        )
        n = len(points) - 1
        total = finite(fsum(lengths))
        stats = SatinStatistics(
            stitch_count=len(commands),
            traversal_count=n,
            additional_split_count=len(commands) - n,
            minimum_length_mm=min(lengths),
            maximum_length_mm=max(lengths),
            average_length_mm=total / len(commands),
            movement_length_mm=total,
            left_length_mm=path.sections[-1].left_mm,
            right_length_mm=path.sections[-1].right_mm,
            centerline_length_mm=path.length_mm,
            minimum_width_mm=path.minimum_width_mm,
            maximum_width_mm=max(widths),
            average_width_mm=finite(average),
            reference_pitch_mm=2 * grid.advances.average_mm,
            reference_advances=grid.advances,
            left_pitch=grid.pitch["LEFT"],
            right_pitch=grid.pitch["RIGHT"],
            left_edge_pitch=grid.edge_pitch["LEFT"],
            right_edge_pitch=grid.edge_pitch["RIGHT"],
            maximum_turn_deg=path.maximum_turn_deg,
            shortened_penetrations=len(grid.retracted),
            compensated_positions=len(points) if amount else 0,
            quality_warnings=warnings,
            bounds=from_points(points),
            initial_position=points[0],
            final_position=points[-1],
        )
        return SatinStitchResult(
            Status.WARNING if warnings else Status.SUCCESS,
            p,
            options,
            obj,
            source_revision,
            thread,
            tuple(diagnostics),
            points[0],
            points[-1],
            commands,
            stats,
            path,
            underlay_start,
            underlay,
        )
    except Failure as exc:
        issue = SatinDiagnostic(
            exc.code,
            Severity.ERROR,
            str(exc),
            obj,
            exc.index,
            exc.measured,
            exc.constraint,
            exc.rail,
            exc.along,
        )
    except LimitError as exc:
        issue = SatinDiagnostic("GENERATION_LIMIT_EXCEEDED", Severity.ERROR, str(exc), obj)
    except (AccuracyError, ArithmeticError) as exc:
        issue = SatinDiagnostic("NUMERICAL_PRECISION_LIMIT", Severity.ERROR, str(exc), obj)
    except (ValidationError, GeometryError) as exc:
        issue = SatinDiagnostic(stage, Severity.ERROR, str(exc), obj)
    return SatinStitchResult(
        Status.ERROR, effective, options, obj, source_revision, thread, (issue,)
    )
