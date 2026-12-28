"""Directed polylines and reusable physical distance indexes."""

from bisect import bisect_left, bisect_right
from dataclasses import dataclass
from itertools import pairwise
from math import ceil, copysign, fsum, ulp

from app.domain.geometry import LineSegment, Path, Point2D, Polyline, Segment, VectorPath

from . import bezier
from .precision import (
    DEFAULT_DEVIATION_MM,
    DEFAULT_LENGTH_ERROR_MM,
    MAX_DEPTH,
    MAX_POINTS,
    AccuracyError,
    GeometryError,
    LimitError,
    finite,
    limit,
    parameter,
    positive,
)
from .primitives import closest_on_segment, distance, lerp, normalize, perpendicular, subtract


def _linear(
    path: Path,
    tolerance_mm: float,
    length_error_mm: float | None,
    max_depth: int,
    junctions: list[int] | None = None,
) -> Polyline:
    positive(tolerance_mm)
    limit(max_depth, MAX_DEPTH, "max_depth")
    if isinstance(path, Polyline):
        return path
    segments = path.segments
    joins = [distance(a.end, b.start) for a, b in pairwise(segments)]
    if path.closed:
        joins.append(distance(segments[-1].end, segments[0].start))
    deviation = tolerance_mm - max(joins, default=0)
    count = sum(not isinstance(s, LineSegment) for s in segments)
    error = None
    if length_error_mm is not None:
        error = (length_error_mm - fsum(joins)) / max(1, count)
    if deviation <= 0 or (error is not None and error <= 0):
        raise AccuracyError("path join gaps exhaust the requested error budget")
    points = [segments[0].start]
    for segment in segments:
        if len(points) >= MAX_POINTS:
            raise LimitError("flattened path too large")
        # A two-arc ring needs more than its two chord endpoints.
        depth = int(path.closed and len(segments) == 2)
        net = bezier._subdivide(
            segment, deviation, error, max_depth, MAX_POINTS - len(points) + 1, depth
        )
        for point in net[1:]:
            if points[-1] != point:
                points.append(point)
        if junctions is not None:
            junctions.append(len(points) - 1)
    if path.closed:
        points.pop()
    try:
        return Polyline(points=points, closed=path.closed)
    except ValueError as exc:
        raise AccuracyError(
            "flattened vertices cannot be represented at domain resolution"
        ) from exc


def flatten(
    path: Path | Segment,
    tolerance_mm: float = DEFAULT_DEVIATION_MM,
    *,
    max_depth: int = MAX_DEPTH,
) -> Polyline:
    if not isinstance(path, (Polyline, VectorPath)):
        path = VectorPath(segments=(path,), closed=False)
    return _linear(path, tolerance_mm, None, max_depth)


def reverse_path(path: Path) -> Path:
    if isinstance(path, VectorPath):
        return VectorPath(
            segments=tuple(bezier.reverse(s) for s in reversed(path.segments)),
            closed=path.closed,
        )
    points = path.points
    return Polyline(
        points=(points[0], *points[:0:-1]) if path.closed else points[::-1], closed=path.closed
    )


def polyline_length(path: Polyline) -> float:
    points = path.points
    closing = distance(points[-1], points[0]) if path.closed else 0.0
    return finite(fsum(distance(a, b) for a, b in pairwise(points)) + closing)


@dataclass(frozen=True, slots=True)
class Nearest:
    point: Point2D
    distance_mm: float
    along_mm: float
    segment_index: int


class PathMeasure:
    """One bounded approximation and prefix table for repeated O(log n) queries."""

    def __init__(
        self,
        path: Path,
        *,
        tolerance_mm: float = DEFAULT_DEVIATION_MM,
        length_error_mm: float = DEFAULT_LENGTH_ERROR_MM,
        max_depth: int = MAX_DEPTH,
    ) -> None:
        junctions: list[int] = []
        line = _linear(
            path,
            tolerance_mm,
            positive(length_error_mm, "length_error_mm"),
            max_depth,
            junctions,
        )
        self.closed = line.closed
        self.points = line.points + (line.points[:1] if line.closed else ())
        cumulative = [0.0]
        carry = 0.0
        for a, b in pairwise(self.points):
            increment = distance(a, b) - carry
            total = finite(cumulative[-1] + increment, "path length")
            if total <= cumulative[-1]:
                raise AccuracyError("edge shorter than cumulative distance resolution")
            carry = (total - cumulative[-1]) - increment
            cumulative.append(total)
        self.cumulative = tuple(cumulative)
        self.length = cumulative[-1]
        # The original segment junctions are editable corners. Tessellation
        # vertices must not become mandatory resampling positions.
        self.junction_indices = (
            tuple(junctions[:-1])
            if isinstance(path, VectorPath)
            else range(1, len(self.points) - 1)
        )
        self._corners = tuple(self.cumulative[i] for i in self.junction_indices)

    def _index(self, s: float) -> int:
        if not 0 <= finite(s, "distance_mm") <= self.length:
            raise GeometryError("distance outside path")
        return min(len(self.points) - 2, bisect_right(self.cumulative, s) - 1)

    def point_at(self, s: float) -> Point2D:
        i = self._index(s)
        a, b = self.points[i], self.points[i + 1]
        if s == self.cumulative[i]:
            return a
        if s == self.cumulative[i + 1]:
            return b
        run = s - self.cumulative[i]
        span = self.cumulative[i + 1] - self.cumulative[i]
        # Avoid a divide/multiply round trip for exact axis-aligned intervals.
        if a.y == b.y and abs(b.x - a.x) == span:
            return Point2D(x=a.x + copysign(run, b.x - a.x), y=a.y)
        if a.x == b.x and abs(b.y - a.y) == span:
            return Point2D(x=a.x, y=a.y + copysign(run, b.y - a.y))
        return lerp(a, b, run / span)

    def at_fraction(self, t: float) -> Point2D:
        return self.point_at(parameter(t) * self.length)

    def tangent(self, s: float) -> Point2D:
        i = self._index(s)
        return normalize(subtract(self.points[i + 1], self.points[i]))

    def normal(self, s: float) -> Point2D:
        return perpendicular(self.tangent(s))

    def subsection(self, start: float, end: float) -> tuple[Point2D, ...]:
        a, b = self.point_at(start), self.point_at(end)
        if start > end:
            raise GeometryError("subsection end precedes start")
        if start == end:
            return (a,)
        interior = self.points[
            bisect_right(self.cumulative, start) : bisect_left(self.cumulative, end)
        ]
        return (a, *interior, b)

    def split(self, s: float) -> tuple[tuple[Point2D, ...], tuple[Point2D, ...]]:
        return self.subsection(0, s), self.subsection(s, self.length)

    def closest(self, p: Point2D, *, require_unique: bool = False) -> Nearest:
        best = None
        ambiguous = False
        for i, (a, b) in enumerate(pairwise(self.points)):
            q = closest_on_segment(p, a, b)
            gap = distance(p, q)
            if best is not None and require_unique:
                tolerance = 8 * max(ulp(self.length), ulp(best.distance_mm), ulp(gap))
                if abs(gap - best.distance_mm) <= tolerance:
                    along = min(self.cumulative[i + 1], self.cumulative[i] + distance(a, q))
                    delta = abs(along - best.along_mm)
                    if self.closed:
                        delta = min(delta, self.length - delta)
                    ambiguous |= delta > tolerance
                elif gap < best.distance_mm:
                    ambiguous = False
            if best is None or gap < best.distance_mm:
                along = min(self.cumulative[i + 1], self.cumulative[i] + distance(a, q))
                best = Nearest(q, gap, along, i)
        assert best is not None
        if ambiguous:
            raise GeometryError("multiple nearest locations along path")
        return best

    def resample(
        self, spacing_mm: float, *, preserve_corners: bool = False, max_points: int = MAX_POINTS
    ) -> tuple[Point2D, ...]:
        spacing = positive(spacing_mm, "spacing_mm")
        limit(max_points, MAX_POINTS, "max_points")
        ratio = self.length / spacing
        if ratio > max_points:
            raise LimitError("sample count exceeds max_points")
        steps = max(1, ceil(ratio))
        if preserve_corners and len(self._corners) + 1 > max_points:
            raise LimitError("corner count exceeds max_points")
        positions = {0.0}
        for i in range(1, steps):
            s = i * spacing
            if self.length - s > ulp(self.length):
                positions.add(s)
        if preserve_corners:
            for corner in self._corners:
                grid = round(corner / spacing) * spacing
                if grid and abs(grid - corner) <= ulp(corner):
                    positions.discard(grid)
                positions.add(corner)
        if not self.closed:
            positions.add(self.length)
        if len(positions) > max_points:
            raise LimitError("sample count exceeds max_points")
        result = []
        for s in sorted(positions):
            p = self.point_at(s)
            if not result or p != result[-1]:
                result.append(p)
        if self.closed and len(result) > 1 and result[-1] == result[0]:
            result.pop()
        return tuple(result)


def path_length(path: Path, error_mm: float = DEFAULT_LENGTH_ERROR_MM) -> float:
    positive(error_mm, "error_mm")
    if isinstance(path, Polyline):
        return polyline_length(path)
    return PathMeasure(path, length_error_mm=error_mm).length
