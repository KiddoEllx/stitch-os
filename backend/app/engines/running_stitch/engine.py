"""Generate a single atomic, machine-independent running stitch fragment."""

from collections.abc import Sequence
from itertools import pairwise
from math import fsum

from pydantic import TypeAdapter, ValidationError

from app.domain.common import Revision
from app.domain.design import EmbroideryObject
from app.domain.geometry import (
    CubicBezierSegment,
    LineSegment,
    Path,
    Point2D,
    Polyline,
    QuadraticBezierSegment,
    Segment,
    VectorPath,
)
from app.domain.parameters import RunningStitchParameters, TripleRunningParameters
from app.domain.plan import Stitch
from app.geometry import AccuracyError, GeometryError, LimitError
from app.geometry.bounds import from_points
from app.geometry.precision import MAX_POINTS, finite
from app.geometry.primitives import distance

from .models import (
    Conflict,
    Diagnostic,
    Parameters,
    RunningOptions,
    RunningStatistics,
    RunningStitchResult,
    Severity,
    Status,
)
from .sampling import Needle, sample
from .traversal import Traversal, prepare

_REVISION = TypeAdapter(Revision)
_DEFAULTS = RunningOptions()


def _path(source: Path | Segment) -> Path:
    if (isinstance(source, Polyline) and len(source.points) > MAX_POINTS) or (
        isinstance(source, VectorPath) and len(source.segments) >= MAX_POINTS
    ):
        raise LimitError("Source exceeds the geometry vertex budget")
    if isinstance(source, (Polyline, VectorPath)):
        return type(source).model_validate(source)
    if isinstance(source, (LineSegment, QuadraticBezierSegment, CubicBezierSegment)):
        return VectorPath(segments=(source,), closed=False)
    raise Conflict("INVALID_GEOMETRY", "Expected a path or supported segment")


def _emit(
    needles: list[Needle],
    repeat: int,
    options: RunningOptions,
    object_id: str | None,
    diagnostics: list[Diagnostic],
) -> tuple[Stitch, ...]:
    commands = []
    maximum = options.maximum_stitch_length_mm
    minimum = options.minimum_stitch_length_mm
    for a, b in pairwise(needles):
        length = distance(a.point, b.point)
        if length == 0:
            raise Conflict("DUPLICATE_POSITION", "Zero-length movement", len(commands))
        if maximum is not None and length > maximum:
            raise Conflict(
                "MAXIMUM_LENGTH_EXCEEDED",
                "Hard maximum exceeded",
                len(commands),
                length,
                maximum,
            )
        if options.strict_minimum and length < minimum:
            raise Conflict(
                "MINIMUM_LENGTH_CONFLICT",
                "Required movement is too short",
                len(commands),
                length,
                minimum,
            )
        for i in range(repeat):
            if length < minimum:
                diagnostics.append(
                    Diagnostic(
                        "SHORT_STITCH",
                        Severity.WARNING,
                        "Movement below preferred minimum",
                        object_id,
                        len(commands),
                        length,
                        minimum,
                    )
                )
            commands.append(Stitch(target=b.point if i % 2 == 0 else a.point))
    return tuple(commands)


def _statistics(
    needles: list[Needle],
    commands: tuple[Stitch, ...],
    traversal: Traversal,
    deviation: float,
    warnings: int,
) -> RunningStatistics:
    start = needles[0].point
    positions = [start, *(c.target for c in commands)]
    lengths = [distance(a, b) for a, b in pairwise(positions)]
    total = finite(fsum(lengths))
    stops = {n.along for n in needles}
    return RunningStatistics(
        stitch_count=len(commands),
        single_stitch_count=len(needles) - 1,
        movement_length_mm=total,
        path_length_mm=traversal.measure.length,
        minimum_length_mm=min(lengths),
        maximum_length_mm=max(lengths),
        average_length_mm=total / len(commands),
        detected_corners=len(traversal.corners),
        preserved_corners=sum(c in stops for c in traversal.corners),
        short_stitch_warnings=warnings,
        bounds=from_points(positions),
        initial_position=start,
        final_position=positions[-1],
        deviation_bound_mm=deviation,
    )


def generate(
    source: Path | Segment | EmbroideryObject,
    parameters: Parameters | None = None,
    *,
    options: RunningOptions = _DEFAULTS,
    entry: Point2D | None = None,
    exit_point: Point2D | None = None,
    source_revision: int | None = None,
) -> RunningStitchResult:
    """Return only STITCH commands. Failures never contain a partial fragment."""
    object_id = source.id if isinstance(source, EmbroideryObject) else None
    thread_id = source.thread_id if isinstance(source, EmbroideryObject) else None
    effective = None
    diagnostics: list[Diagnostic] = []
    stage = "INVALID_PARAMETERS"
    try:
        options = RunningOptions.model_validate(options)
        if source_revision is not None:
            source_revision = _REVISION.validate_python(source_revision)
        if isinstance(source, EmbroideryObject):
            if parameters is not None or entry is not None or exit_point is not None:
                raise Conflict(stage, "Use the object's parameters and placement hints")
            stage = "INVALID_GEOMETRY"
            obj = EmbroideryObject.model_validate(source)
            parameters, entry, exit_point = obj.parameters, obj.entry, obj.exit
            source = obj.geometry
        stage = "INVALID_PARAMETERS"
        if not isinstance(parameters, (RunningStitchParameters, TripleRunningParameters)):
            raise Conflict(stage, "Running or triple running parameters required")
        effective = type(parameters).model_validate(parameters)
        target = effective.stitch_length_mm
        maximum = options.maximum_stitch_length_mm
        if target < options.minimum_stitch_length_mm or (
            maximum is not None and target > maximum
        ):
            raise Conflict(stage, "Target must lie between minimum and maximum")
        repeat = effective.repeat_count if isinstance(effective, TripleRunningParameters) else 1
        if repeat > options.maximum_generated_stitches:
            raise LimitError("Repeat count exceeds the generation limit")
        stage = "INVALID_ENTRY_POINT"
        if entry is not None:
            entry = Point2D.model_validate(entry)
        stage = "INVALID_EXIT_POINT"
        if exit_point is not None:
            exit_point = Point2D.model_validate(exit_point)
        stage = "INVALID_GEOMETRY"
        path = _path(source)
        stage = "NUMERICAL_PRECISION_LIMIT"
        traversal = prepare(path, options, entry, exit_point)
        if traversal.projected_mm:
            diagnostics.append(
                Diagnostic(
                    "SEAM_PROJECTED",
                    Severity.INFO,
                    "Entry projected onto the measured boundary",
                    object_id,
                    measured_mm=traversal.projected_mm,
                    constraint_mm=options.projection_limit_mm,
                )
            )
        needles, deviation = sample(traversal, target, options, repeat)
        commands = _emit(needles, repeat, options, object_id, diagnostics)
        warnings = sum(d.severity == Severity.WARNING for d in diagnostics)
        stats = _statistics(needles, commands, traversal, deviation, warnings)
        return RunningStitchResult(
            Status.WARNING if warnings else Status.SUCCESS,
            effective,
            options,
            object_id,
            source_revision,
            thread_id,
            tuple(diagnostics),
            stats.initial_position,
            stats.final_position,
            commands,
            stats,
        )
    except Conflict as error:
        issue = Diagnostic(
            error.code,
            Severity.ERROR,
            str(error),
            object_id,
            error.index,
            error.measured,
            error.constraint,
        )
    except LimitError as error:
        issue = Diagnostic("GENERATION_LIMIT_EXCEEDED", Severity.ERROR, str(error), object_id)
    except (AccuracyError, OverflowError) as error:
        issue = Diagnostic("NUMERICAL_PRECISION_LIMIT", Severity.ERROR, str(error), object_id)
    except (ValidationError, GeometryError) as error:
        issue = Diagnostic(stage, Severity.ERROR, str(error), object_id)
    return RunningStitchResult(
        Status.ERROR, effective, options, object_id, source_revision, thread_id, (issue,)
    )


def generate_points(
    points: Sequence[Point2D],
    parameters: Parameters,
    *,
    closed: bool,
    options: RunningOptions = _DEFAULTS,
) -> RunningStitchResult:
    """Explicitly clean exact adjacent repeats before constructing a schema polyline."""
    from app.geometry.cleanup import deduplicate

    if len(points) > MAX_POINTS:
        raise LimitError("Too many raw vertices")
    cleaned = deduplicate(points, closed=closed)
    if len(cleaned) < 2:
        issue = Diagnostic(
            "ZERO_LENGTH_PATH" if cleaned else "EMPTY_PATH",
            Severity.ERROR,
            "At least two distinct positions required",
        )
        return RunningStitchResult(
            Status.ERROR, parameters, options, None, None, None, (issue,)
        )
    return generate(Polyline(points=cleaned, closed=closed), parameters, options=options)
