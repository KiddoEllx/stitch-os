"""Generate independently positioned fill intervals without inter-fragment movement."""

from itertools import pairwise
from math import fsum

from pydantic import TypeAdapter, ValidationError

from app.domain.common import Revision
from app.domain.design import EmbroideryObject
from app.domain.parameters import TatamiFillParameters
from app.domain.plan import Stitch
from app.engines.running_stitch.models import Conflict, Severity, Status
from app.engines.underlay import has_underlay
from app.geometry import AccuracyError, GeometryError, LimitError
from app.geometry.bounds import from_points
from app.geometry.precision import finite
from app.geometry.primitives import axis, distance

from .models import (
    DEFAULTS,
    FillDiagnostic,
    FillFragment,
    FillRow,
    FillStatistics,
    TatamiFillResult,
    TatamiOptions,
)
from .preparation import Areas, Prepared, check_fragment, crowding, intervals, prepare
from .sampling import sample, stagger_mm
from .underlay import check_layers, generate_underlay

_REVISION = TypeAdapter(Revision)


def _statistics(
    prepared: Prepared,
    rows: list[FillRow],
    lengths: list[float],
    adjusted: int,
    p: TatamiFillParameters,
    issues: list[FillDiagnostic],
) -> FillStatistics:
    count = len(lengths)
    total = finite(fsum(lengths))
    fragments = [f for row in rows for f in row.fragments]
    represented = len({f.region_id for f in fragments})
    gaps = [finite(b.offset_mm - a.offset_mm) for a, b in pairwise(rows)]
    if gaps and min(gaps) <= 0:
        raise AccuracyError("Row separation is below coordinate resolution")
    bounds = (
        from_points(q for f in fragments for q in (f.initial_position, f.final_position))
        if count
        else None
    )
    return FillStatistics(
        row_count=len(rows),
        interval_count=len(fragments),
        fragment_count=len(fragments),
        stitch_count=count,
        represented_regions=represented,
        unrepresented_regions=len(prepared.regions) - represented,
        original_area_mm2=prepared.original_area,
        effective_area_mm2=prepared.effective_area,
        original_bounds=prepared.original_bounds,
        effective_bounds=prepared.effective_bounds,
        movement_length_mm=total,
        minimum_length_mm=min(lengths, default=None),
        maximum_length_mm=max(lengths, default=None),
        average_length_mm=total / count if count else None,
        stitches_per_mm=finite(count / total) if count else None,
        average_row_spacing_mm=fsum(gaps) / len(gaps) if gaps else None,
        maximum_row_gap_mm=max(gaps, default=None),
        requested_stitch_length_mm=p.stitch_length_mm,
        angle_deg=p.angle_deg,
        stagger=p.stagger,
        short_stitch_count=sum(d.code == "SHORT_STITCH" for d in issues),
        adjusted_stitch_count=adjusted,
        quality_warnings=sum(d.severity == Severity.WARNING for d in issues),
        bounds=bounds,
    )


def generate(
    source: Areas | EmbroideryObject,
    parameters: TatamiFillParameters | None = None,
    *,
    options: TatamiOptions = DEFAULTS,
    source_revision: int | None = None,
) -> TatamiFillResult:
    """Return only complete rows. Invalid requests never expose partial fragments."""
    obj = source.id if isinstance(source, EmbroideryObject) else None
    thread = source.thread_id if isinstance(source, EmbroideryObject) else None
    rid = row_id = iid = None
    stage = "INVALID_PARAMETERS"
    p = None
    issues = []
    try:
        options = TatamiOptions.model_validate(options)
        if source_revision is not None:
            source_revision = _REVISION.validate_python(source_revision)
        if isinstance(source, EmbroideryObject):
            if parameters is not None:
                raise Conflict(stage, "Use the editable object's parameters")
            record = EmbroideryObject.model_validate(source)
            parameters = record.parameters
            source = record.geometry
            if record.entry or record.exit:
                issues.append(
                    FillDiagnostic(
                        "PLACEMENT_DEFERRED",
                        Severity.INFO,
                        "Object placement hints remain with the caller for sequencing",
                        obj,
                    )
                )
        if not isinstance(parameters, TatamiFillParameters):
            raise Conflict(stage, "Supply TATAMI_FILL parameters")
        p = TatamiFillParameters.model_validate(parameters)
        options = options.resolve(p)
        check_layers(p, options)
        stage = "INVALID_FILL_GEOMETRY"
        prepared = prepare(source, p, options, issues, obj)
        stage = "NUMERICAL_PRECISION_LIMIT"
        clipped = intervals(prepared, p, options, issues, obj)
        direction = axis(p.angle_deg)
        rows = []
        lengths = []
        adjusted = 0
        minimum = options.minimum_preferred_stitch_length_mm
        maximum = options.maximum_stitch_length_mm
        preferred = options.maximum_preferred_row_spacing_mm
        if preferred and p.row_spacing_mm > preferred:
            issues.append(
                FillDiagnostic(
                    "EXCESSIVE_ROW_SPACING",
                    Severity.WARNING,
                    "Reduce row spacing to meet the coverage preference",
                    obj,
                    measured_mm=p.row_spacing_mm,
                    constraint_mm=preferred,
                )
            )
        if not clipped:
            issues.append(
                FillDiagnostic(
                    "EMPTY_FILL_REGION",
                    Severity.WARNING,
                    "No fill generated. Review spacing, phase or compensation",
                    obj,
                )
            )
        for row_id, parts in sorted(clipped.items()):
            reverse = options.reverse_start ^ (
                options.alternate_row_direction and bool(row_id % 2)
            )
            phase = stagger_mm(p, row_id)
            fragments = []
            for iid, (rid, segment) in enumerate(parts):
                points, changes = sample(
                    segment,
                    direction,
                    phase,
                    p,
                    options,
                    options.maximum_generated_stitches - len(lengths),
                )
                adjusted += changes
                if reverse:
                    points.reverse()
                check_fragment(prepared.shapes[rid], points)
                if distance(points[0], points[-1]) < minimum:
                    issues.append(
                        FillDiagnostic(
                            "SHORT_FILL_INTERVAL",
                            Severity.WARNING,
                            "Required interval is shorter than the preferred movement",
                            obj,
                            measured_mm=distance(points[0], points[-1]),
                            constraint_mm=minimum,
                            region_id=rid,
                            row_id=row_id,
                            interval_id=iid,
                        )
                    )
                commands = []
                for j, (a, b) in enumerate(pairwise(points)):
                    length = distance(a, b)
                    if not length:
                        raise Conflict(
                            "ZERO_LENGTH_INTERVAL", "Increase spacing or move origin", j
                        )
                    if maximum is not None and length > maximum:
                        raise Conflict(
                            "MAXIMUM_LENGTH_EXCEEDED",
                            "Reduce stitch target",
                            j,
                            length,
                            maximum,
                        )
                    if length < minimum:
                        issues.append(
                            FillDiagnostic(
                                "SHORT_STITCH",
                                Severity.WARNING,
                                "Review edge spacing or lower the preference",
                                obj,
                                j,
                                length,
                                minimum,
                                rid,
                                row_id,
                                iid,
                            )
                        )
                    commands.append(Stitch(target=b))
                    lengths.append(length)
                fragments.append(
                    FillFragment(rid, row_id, iid, segment, points[0], tuple(commands))
                )
            if reverse:
                fragments.reverse()
            assert options.row_phase_mm is not None
            rows.append(
                FillRow(
                    row_id,
                    options.row_phase_mm + row_id * p.row_spacing_mm,
                    phase,
                    reverse,
                    tuple(fragments),
                )
            )
        pressure = crowding(rows, minimum, obj)
        if pressure:
            issues.append(pressure)
        underlay = ()
        if rows and has_underlay(p.underlay):
            rid = row_id = iid = None
            budget = options.maximum_generated_stitches - len(lengths)
            underlay = generate_underlay(prepared, rows, p, options, budget, issues, obj)
        stats = _statistics(prepared, rows, lengths, adjusted, p, issues)
        return TatamiFillResult(
            Status.WARNING if stats.quality_warnings else Status.SUCCESS,
            p,
            options,
            obj,
            source_revision,
            thread,
            tuple(issues),
            tuple(rows),
            prepared.regions,
            stats,
            underlay,
            prepared.sources if underlay else (),
        )
    except Conflict as exc:
        issue = FillDiagnostic(
            exc.code,
            Severity.ERROR,
            str(exc),
            obj,
            exc.index,
            exc.measured,
            exc.constraint,
            rid,
            row_id,
            iid,
        )
    except LimitError as exc:
        issue = FillDiagnostic(
            "GENERATION_LIMIT_EXCEEDED",
            Severity.ERROR,
            str(exc),
            obj,
            region_id=rid,
            row_id=row_id,
            interval_id=iid,
        )
    except (AccuracyError, ArithmeticError) as exc:
        issue = FillDiagnostic(
            "NUMERICAL_PRECISION_LIMIT",
            Severity.ERROR,
            str(exc),
            obj,
            region_id=rid,
            row_id=row_id,
            interval_id=iid,
        )
    except (ValidationError, GeometryError) as exc:
        issue = FillDiagnostic(
            stage, Severity.ERROR, str(exc), obj, region_id=rid, row_id=row_id, interval_id=iid
        )
    return TatamiFillResult(Status.ERROR, p, options, obj, source_revision, thread, (issue,))
