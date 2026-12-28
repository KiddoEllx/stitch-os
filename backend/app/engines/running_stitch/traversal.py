"""Resolve entry, exit, seam and authored direction changes before stitching."""

from dataclasses import dataclass
from math import ulp

from app.domain.geometry import LineSegment, Path, Point2D, Polyline, Segment, VectorPath
from app.geometry import GeometryError, PathMeasure, reverse_path
from app.geometry.bezier import controls
from app.geometry.precision import DEFAULT_DEVIATION_MM
from app.geometry.primitives import angle_between, distance, subtract

from .models import Conflict, RunningOptions


@dataclass(frozen=True, slots=True)
class Traversal:
    measure: PathMeasure
    corners: tuple[float, ...]
    flattening_mm: float
    projected_mm: float


def _direction(segment: Segment, incoming: bool) -> Point2D:
    # First distinct control gives the one-sided tangent even at a stationary end.
    net = controls(segment)
    if incoming:
        return subtract(net[-1], next(p for p in reversed(net[:-1]) if p != net[-1]))
    return subtract(next(p for p in net[1:] if p != net[0]), net[0])


def _corners(path: Path, metric: PathMeasure, threshold: float) -> list[int]:
    indices = []
    vertices = metric.points
    if path.closed:
        indices.append(0)
    indices.extend(metric.junction_indices)
    corners = []
    for order, i in enumerate(indices, start=0 if path.closed else 1):
        if isinstance(path, Polyline):
            before = subtract(vertices[i], vertices[i - 1 if i else -2])
            after = subtract(vertices[i + 1], vertices[i])
        else:
            before = _direction(path.segments[order - 1], True)
            after = _direction(path.segments[order], False)
        angle = angle_between(before, after)
        if angle > 0 and angle + 4 * ulp(threshold) >= threshold:
            corners.append(i)
    return corners


def _reverse(path: Path, entry: Point2D | None, options: RunningOptions) -> bool:
    if not options.nearest_endpoint:
        return options.reverse_direction
    if path.closed or entry is None:
        raise Conflict("INVALID_ENTRY_POINT", "Nearest entry requires an open path and hint")
    if isinstance(path, Polyline):
        a, b = path.points[0], path.points[-1]
    else:
        a, b = path.segments[0].start, path.segments[-1].end
    first, last = distance(entry, a), distance(entry, b)
    if abs(first - last) <= 8 * max(ulp(first), ulp(last)):
        raise Conflict("AMBIGUOUS_ENTRY", "Both endpoints are equally close")
    return last < first


def _seam(
    metric: PathMeasure, corners: list[int], entry: Point2D, limit: float
) -> tuple[PathMeasure, list[int], float]:
    try:
        nearest = metric.closest(entry, require_unique=True)
    except GeometryError as exc:
        raise Conflict("AMBIGUOUS_ENTRY", str(exc)) from exc
    if nearest.distance_mm > limit and not entry.coincides(nearest.point):
        raise Conflict(
            "INVALID_ENTRY_POINT",
            "Seam outside projection limit",
            measured=nearest.distance_mm,
            constraint=limit,
        )
    points = metric.points[:-1]
    first = nearest.segment_index
    seam = nearest.point
    if seam.coincides(metric.points[first + 1]):
        first = (first + 1) % len(points)
    inserted = not seam.coincides(points[first])
    if inserted:
        first = (first + 1) % len(points)
    ordered = points[first:] + points[:first]
    if inserted:
        ordered = (seam, *ordered)
    if first or inserted:
        metric = PathMeasure(Polyline(points=ordered, closed=True))
        corners = sorted((i - first) % len(points) + int(inserted) for i in corners)
    return metric, corners, distance(entry, metric.points[0])


def prepare(
    path: Path, options: RunningOptions, entry: Point2D | None, exit_point: Point2D | None
) -> Traversal:
    if _reverse(path, entry, options):
        path = reverse_path(path)
    tolerance = min(DEFAULT_DEVIATION_MM, options.maximum_curve_deviation_mm / 4)
    if tolerance == 0:
        raise Conflict("NUMERICAL_PRECISION_LIMIT", "Deviation budget underflows")
    metric = PathMeasure(path, tolerance_mm=tolerance)
    resolution = 8 * max(
        ulp(metric.length), max(max(ulp(p.x), ulp(p.y)) for p in metric.points)
    )
    if options.maximum_curve_deviation_mm < resolution:
        raise Conflict(
            "NUMERICAL_PRECISION_LIMIT",
            "Deviation below coordinate resolution",
            measured=resolution,
            constraint=options.maximum_curve_deviation_mm,
        )
    corners = _corners(path, metric, options.corner_detection_angle_deg)
    projected = 0.0
    if path.closed and entry is not None:
        metric, corners, projected = _seam(metric, corners, entry, options.projection_limit_mm)
    elif (
        entry is not None
        and not options.nearest_endpoint
        and not entry.coincides(metric.points[0])
    ):
        raise Conflict("INVALID_ENTRY_POINT", "Entry must match the selected start")
    if exit_point is not None and not exit_point.coincides(metric.points[-1]):
        raise Conflict("INVALID_EXIT_POINT", "Exit must match the selected end")
    # Straight vector paths with imperfect joins still consume a deviation budget.
    budget = 0.0
    if isinstance(path, VectorPath):
        if any(not isinstance(s, LineSegment) for s in path.segments):
            budget = tolerance
        else:
            ends = path.segments
            budget = max(
                (
                    distance(s.end, ends[(i + 1) % len(ends)].start)
                    for i, s in enumerate(ends)
                    if path.closed or i + 1 < len(ends)
                ),
                default=0.0,
            )
    return Traversal(metric, tuple(metric.cumulative[i] for i in corners), budget, projected)
