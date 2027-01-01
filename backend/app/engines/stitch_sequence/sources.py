"""Bind generator output to a design snapshot without resampling it."""

from collections.abc import Iterator, Sequence
from dataclasses import dataclass, replace
from itertools import chain
from math import isfinite
from typing import NoReturn

from app.domain.design import EmbroideryDesign, EmbroideryObject
from app.domain.geometry import JOIN_TOLERANCE_MM, Point2D, PolygonGeometry
from app.domain.parameters import ManualStitchParameters, StitchType
from app.domain.plan import Stitch
from app.engines.running_stitch import Diagnostic, RunningStitchResult, Severity, Status
from app.engines.satin_stitch import SatinStitchResult
from app.engines.tatami_fill import (
    FillFragment,
    FillRow,
    TatamiFillResult,
    UnderlayFragment,
)
from app.geometry import _geos as geo
from app.geometry.primitives import distance

from .models import (
    BoundResult,
    Generated,
    Role,
    SequenceDiagnostic,
    SequenceOptions,
    Source,
)

Inputs = Sequence[BoundResult | Generated]
_TYPES = {
    StitchType.RUNNING: RunningStitchResult,
    StitchType.TRIPLE_RUNNING: RunningStitchResult,
    StitchType.SATIN: SatinStitchResult,
    StitchType.TATAMI_FILL: TatamiFillResult,
}


@dataclass(frozen=True, slots=True)
class Fragment:
    source: Source
    start: Point2D
    commands: tuple[Stitch, ...]
    region: geo.sh.Polygon | None = None
    role: Role = "SOURCE"

    @property
    def end(self) -> Point2D:
        return self.commands[-1].target


class Rejected(ValueError):
    pass


class Report:
    def __init__(self) -> None:
        self.issues: list[Diagnostic] = []
        self.obj: str | None = None
        self.source: Source | None = None
        self.index: int | None = None

    def record(
        self,
        code: str,
        message: str,
        severity: Severity = Severity.WARNING,
        stitch: int | None = None,
    ) -> None:
        s = self.source
        self.issues.append(
            SequenceDiagnostic(
                code,
                severity,
                message,
                s.object_id if s else self.obj,
                stitch,
                fragment_ordinal=s.ordinal if s else None,
                region_id=s.region_id if s else None,
                row_id=s.row_id if s else None,
                interval_id=s.interval_id if s else None,
                command_index=self.index,
            )
        )

    def fail(self, code: str, message: str, stitch: int | None = None) -> NoReturn:
        self.record(code, message, Severity.ERROR, stitch)
        raise Rejected(message)


def _bind(design: EmbroideryDesign, results: Inputs, report: Report) -> dict[str, Generated]:
    visible = {
        obj.id: obj
        for layer in design.layers
        if layer.visible
        for obj in layer.objects
        if obj.visible
    }
    if not isinstance(results, (tuple, list)):
        report.fail("INVALID_INPUT", "Supply a list or tuple of generator results")
    by_id = {}
    for item in results:
        result = item.result if isinstance(item, BoundResult) else item
        if not isinstance(result, Generated):
            report.fail("INVALID_RESULT", "Expected a supported generator result")
        key = item.source_object_id
        report.obj = key if isinstance(key, str) else None
        if (
            not report.obj
            or type(item.source_revision) is not int
            or not isinstance(item.thread_id, str)
        ):
            report.fail("UNBOUND_RESULT", "Provide object ID, revision and thread explicitly")
        if key not in visible:
            report.fail("UNKNOWN_SOURCE", "Only supply results for visible objects")
        if key in by_id:
            report.fail("DUPLICATE_RESULT", "Duplicate result for one source")
        if result.source_object_id is not None and result.source_object_id != key:
            report.fail("SOURCE_MISMATCH", "Binding conflicts with source identity")
        if item.source_revision != design.revision or (
            result.source_revision is not None
            and (
                type(result.source_revision) is not int
                or result.source_revision != design.revision
            )
        ):
            report.fail("STALE_RESULT", "Supply results from this design revision")
        if item.thread_id != visible[key].thread_id or result.thread_id not in (
            None,
            item.thread_id,
        ):
            report.fail("THREAD_MISMATCH", "Thread ID disagrees with the design or result")
        by_id[key] = result
    return by_id


def _validate(fragment: Fragment, declared: Point2D | None, report: Report) -> None:
    point = Point2D.model_validate(fragment.start)
    if not isinstance(fragment.start, Point2D) or not fragment.commands:
        report.fail("INVALID_FRAGMENT", "A source requires a start and at least one stitch")
    for j, c in enumerate(fragment.commands):
        if (
            type(c) is not Stitch
            or c.kind != "STITCH"
            or not isinstance(c.target, Point2D)
            or not isfinite(c.target.x)
            or not isfinite(c.target.y)
            or c.target == point
        ):
            report.fail("INVALID_SOURCE_COMMAND", "Expected a finite, nonzero STITCH", j)
        point = c.target
    if fragment.region is None and (not isinstance(declared, Point2D) or point != declared):
        report.fail("ENDPOINT_MISMATCH", "Replayed endpoint differs from declared position")
    if fragment.region is not None:
        path = geo.sh.LineString(
            [geo.xy(fragment.start), *(geo.xy(c.target) for c in fragment.commands)]
        )
        if not fragment.region.covers(path):
            report.fail("INVALID_FILL_FRAGMENT", "Source stitches leave their effective region")


def _fill_underlay(
    result: TatamiFillResult, obj: EmbroideryObject, revision: int, report: Report
) -> Iterator[Fragment]:
    """Runs before the rows. Their regions precede compensation and have their own indices."""
    shapes = {}
    if not isinstance(result.underlay, tuple):
        report.fail("INVALID_FILL_FRAGMENT", "Expected an immutable underlay sequence")
    for ordinal, f in enumerate(result.underlay):
        if (
            not isinstance(f, UnderlayFragment)
            or type(f.region_id) is not int
            or not 0 <= f.region_id < len(result.underlay_regions)
        ):
            report.fail("INVALID_FILL_FRAGMENT", "Invalid underlay run or region")
        if f.region_id not in shapes:
            region = PolygonGeometry.model_validate(result.underlay_regions[f.region_id])
            shape = geo.polygon(region, result.options.maximum_curve_deviation_mm)
            geo.sh.prepare(shape)
            shapes[f.region_id] = shape
        yield Fragment(
            Source(obj.id, revision, obj.thread_id, ordinal, f.region_id),
            f.initial_position,
            f.commands,
            shapes[f.region_id],
            "UNDERLAY",
        )


def _fill(
    result: TatamiFillResult, obj: EmbroideryObject, revision: int, report: Report
) -> Iterator[Fragment]:
    shapes = {}
    seen = set()
    previous = None
    ordinal = len(result.underlay)
    for row in result.rows:
        if (
            not isinstance(row, FillRow)
            or type(row.row_id) is not int
            or not row.fragments
            or (previous is not None and row.row_id <= previous)
        ):
            report.fail("INVALID_FILL_ROW", "Invalid or duplicate fill row")
        previous = row.row_id
        for f in row.fragments:
            if (
                not isinstance(f, FillFragment)
                or not isinstance(f.commands, tuple)
                or not f.commands
            ):
                report.fail("INVALID_FILL_FRAGMENT", "Expected a nonempty fill fragment")
            s = Source(
                obj.id, revision, obj.thread_id, ordinal, f.region_id, f.row_id, f.interval_id
            )
            report.source = s
            if (
                type(f.region_id) is not int
                or not 0 <= f.region_id < len(result.effective_regions)
                or type(f.row_id) is not int
                or f.row_id != row.row_id
                or type(f.interval_id) is not int
                or not 0 <= f.interval_id < len(row.fragments)
                or (f.row_id, f.interval_id) in seen
            ):
                report.fail("INVALID_FILL_FRAGMENT", "Invalid or repeated interval identity")
            seen.add((f.row_id, f.interval_id))
            if f.region_id not in shapes:
                region = PolygonGeometry.model_validate(result.effective_regions[f.region_id])
                shape = geo.polygon(region, result.options.maximum_curve_deviation_mm)
                geo.sh.prepare(shape)
                shapes[f.region_id] = shape
            yield Fragment(s, f.initial_position, f.commands, shapes[f.region_id])
            a, b = f.interval.start, f.interval.end
            if row.reversed:
                a, b = b, a
            inset = result.options.edge_inset_mm
            if (
                abs(distance(a, f.initial_position) - inset) > JOIN_TOLERANCE_MM
                or abs(distance(b, f.final_position) - inset) > JOIN_TOLERANCE_MM
            ):
                report.fail(
                    "ENDPOINT_MISMATCH", "Fill endpoints disagree with interval and inset"
                )
            ordinal += 1


@geo.guarded
def normalize(
    design: EmbroideryDesign, results: Inputs, opts: SequenceOptions, report: Report
) -> list[Fragment]:
    by_id = _bind(design, results, report)
    fragments = []
    remaining = min(opts.maximum_source_stitches, opts.maximum_total_commands - 1)
    for layer in design.layers:
        if not layer.visible:
            continue
        for obj in layer.objects:
            if not obj.visible:
                continue
            report.obj = obj.id
            report.source = None
            if isinstance(obj.parameters, ManualStitchParameters):
                if obj.id in by_id:
                    report.fail(
                        "SOURCE_MISMATCH", "Manual stitches already specify every target"
                    )
                points = obj.parameters.path.positions
                if len(points) < 2:
                    report.fail("INVALID_FRAGMENT", "Add a target after the initial position")
                remaining -= len(points) - 1
                if remaining < 0:
                    report.fail(
                        "SEQUENCE_LIMIT_EXCEEDED", "Source or total command limit exceeded"
                    )
                report.source = Source(obj.id, design.revision, obj.thread_id, 0)
                manual = Fragment(
                    report.source, points[0], tuple(Stitch(target=p) for p in points[1:])
                )
                _validate(manual, points[-1], report)
                fragments.append(manual)
                continue
            expected = _TYPES.get(obj.stitch_type)
            if expected is None:
                report.fail("UNSUPPORTED_OBJECT", f"Unsupported visible type {obj.stitch_type}")
            result = by_id.get(obj.id)
            if result is None:
                report.fail("MISSING_RESULT", "Generate the visible object before sequencing")
            if not isinstance(result, expected):
                report.fail("SOURCE_MISMATCH", "Generator type conflicts with the object")
            for d in result.diagnostics:
                if not isinstance(d, Diagnostic) or d.source_object_id not in (None, obj.id):
                    report.fail("INVALID_RESULT", "Invalid upstream diagnostic")
                report.issues.append(replace(d, source_object_id=obj.id))
            if result.status not in (Status.SUCCESS, Status.WARNING) or any(
                d.severity == Severity.ERROR for d in result.diagnostics
            ):
                report.fail("GENERATION_FAILED", "Source generation did not succeed")
            if result.parameters != obj.parameters:
                report.fail("SOURCE_MISMATCH", "Generated parameters disagree with the object")
            if isinstance(result, TatamiFillResult):
                if result.statistics and result.statistics.row_count != len(result.rows):
                    report.fail("INVALID_RESULT", "Fill row count disagrees with statistics")
                if not result.rows:
                    if (
                        not result.statistics
                        or result.statistics.stitch_count
                        or result.statistics.fragment_count
                    ):
                        report.fail("INVALID_RESULT", "Inconsistent empty fill statistics")
                    if not opts.skip_empty_fills:
                        report.fail("EMPTY_FILL", "Visible fill has no rows")
                    report.record("EMPTY_FILL_SKIPPED", "Skipped empty fill at caller request")
                    continue
                items = chain(
                    _fill_underlay(result, obj, design.revision, report),
                    _fill(result, obj, design.revision, report),
                )
            else:
                source = Source(obj.id, design.revision, obj.thread_id, 0)
                items = (Fragment(source, result.initial_position, result.commands),)
                if isinstance(result, SatinStitchResult) and result.underlay:
                    # Validation below requires this pass to end exactly at the top start.
                    under = Fragment(
                        source, result.underlay_start, result.underlay, role="UNDERLAY"
                    )
                    items = (under, replace(items[0], source=replace(source, ordinal=1)))
            start = remaining
            first = len(fragments)
            runs = underlay = 0
            for f in items:
                report.source = f.source
                if not isinstance(f.commands, tuple):
                    report.fail(
                        "INVALID_SOURCE_COMMAND", "Expected an immutable command sequence"
                    )
                remaining -= len(f.commands)
                if remaining < 0:
                    report.fail(
                        "SEQUENCE_LIMIT_EXCEEDED", "Source or total command limit exceeded"
                    )
                _validate(
                    f,
                    None
                    if isinstance(result, TatamiFillResult)
                    else result.initial_position
                    if f.role == "UNDERLAY"
                    else result.final_position,
                    report,
                )
                if f.role == "UNDERLAY":
                    runs += 1
                    underlay += len(f.commands)
                fragments.append(f)
            if (
                isinstance(result, TatamiFillResult)
                and result.statistics
                and result.statistics.fragment_count != len(fragments) - first - runs
            ):
                report.fail("INVALID_RESULT", "Fragment count disagrees with statistics")
            if result.statistics and (
                result.statistics.stitch_count != start - remaining - underlay
            ):
                report.fail("SOURCE_MISMATCH", "Source command count disagrees with statistics")
    report.obj = None
    report.source = None
    if not fragments:
        report.fail("EMPTY_SEQUENCE", "No visible sewn fragments. Cannot finalize")
    if set(opts.stop_after) - {f.source.object_id for f in fragments}:
        report.fail("INVALID_STOP", "STOP requires a usable visible object boundary")
    return fragments
