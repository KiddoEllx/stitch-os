"""Monotone piecewise arc correspondence on a validated, linearized ribbon."""

from bisect import bisect_left, bisect_right
from dataclasses import dataclass
from itertools import pairwise
from math import ulp

from app.domain.geometry import (
    JOIN_TOLERANCE_MM,
    LineSegment,
    Path,
    Point2D,
    Polyline,
    SatinColumn,
    Segment,
    VectorPath,
)
from app.geometry import AccuracyError, GeometryError, LimitError, PathMeasure, reverse_path
from app.geometry import _geos as geo
from app.geometry.precision import MAX_POINTS, finite
from app.geometry.primitives import (
    ORIGIN,
    angle_between,
    cross,
    distance,
    lerp,
    midpoint,
    normalize,
    point_segment_distance,
    subtract,
)

from .models import DEFAULTS, Failure, Rail, SatinOptions


def column_from_rails(
    left: Path | Segment, right: Path | Segment, guides: tuple[LineSegment, ...] = ()
) -> SatinColumn:
    def path(rail: Path | Segment) -> Path:
        if isinstance(rail, (Polyline, VectorPath)):
            return rail
        return VectorPath(segments=(rail,), closed=False)

    return SatinColumn(left_rail=path(left), right_rail=path(right), guides=guides)


@dataclass(frozen=True, slots=True)
class Section:
    left: Point2D
    right: Point2D
    left_mm: float
    right_mm: float

    @property
    def width_mm(self) -> float:
        return distance(self.left, self.right)

    @property
    def midpoint(self) -> Point2D:
        return midpoint(self.left, self.right)

    @property
    def direction(self) -> Point2D | None:
        return normalize(subtract(self.right, self.left)) if self.left != self.right else None


@dataclass(frozen=True, slots=True)
class Correspondence:
    sections: tuple[Section, ...]
    cumulative: tuple[float, ...]
    guide_distances: tuple[float, ...]
    closed: bool
    right_reversed: bool
    minimum_width_mm: float
    maximum_turn_deg: float
    left_turn_deg: float
    right_turn_deg: float

    @property
    def length_mm(self) -> float:
        return self.cumulative[-1]

    def _index(self, s: float) -> int:
        if not 0 <= finite(s) <= self.length_mm:
            raise GeometryError("Centerline distance outside column")
        return min(len(self.sections) - 2, bisect_right(self.cumulative, s) - 1)

    def at(self, s: float) -> Section:
        i = self._index(s)
        a, b = self.sections[i : i + 2]
        lo, hi = self.cumulative[i : i + 2]
        if s == lo:
            return a
        if s == hi:
            return b
        t = (s - lo) / (hi - lo)
        return Section(
            lerp(a.left, b.left, t),
            lerp(a.right, b.right, t),
            a.left_mm + t * (b.left_mm - a.left_mm),
            a.right_mm + t * (b.right_mm - a.right_mm),
        )

    def tangent(self, s: float) -> Point2D:
        i = self._index(s)
        return normalize(subtract(self.sections[i + 1].midpoint, self.sections[i].midpoint))

    def turn_deg(self, s: float) -> float:
        i = self._index(s)
        if self.closed and s == self.length_mm:
            i = 0
        elif s != self.cumulative[i] or (not i and not self.closed):
            return 0.0
        return angle_between(
            self.tangent(self.cumulative[i - 1 if i else -2]), self.tangent(self.cumulative[i])
        )


def _project(metric: PathMeasure, p: Point2D, rail: Rail, tolerance: float) -> float:
    try:
        hit = metric.closest(p, require_unique=True)
    except GeometryError as exc:
        raise Failure(
            "INVALID_DIRECTION_GUIDE", "Guide has multiple projections", rail=rail
        ) from exc
    if hit.distance_mm > tolerance and not hit.point.coincides(p):
        raise Failure(
            "INVALID_DIRECTION_GUIDE",
            "Move guide endpoint onto its rail",
            rail=rail,
            measured=hit.distance_mm,
            constraint=tolerance,
        )
    for i in (hit.segment_index, hit.segment_index + 1):
        if hit.point.coincides(metric.points[i]):
            return metric.cumulative[i]
    return hit.along_mm


def _align(
    left: PathMeasure,
    right: PathMeasure,
    guides: list[tuple[float, float]],
    options: SatinOptions,
) -> bool:
    if options.rail_alignment_mode != "AUTO":
        return options.rail_alignment_mode == "REVERSE_RIGHT"
    if left.closed:
        return geo.sh.is_ccw(
            geo.sh.LinearRing(list(map(geo.xy, left.points)))
        ) != geo.sh.is_ccw(geo.sh.LinearRing(list(map(geo.xy, right.points))))
    a, b = left.points[0], left.points[-1]
    c, d = right.points[0], right.points[-1]
    direct = distance(a, c) + distance(b, d)
    reverse = distance(a, d) + distance(b, c)
    # End guides and directed pairs can disambiguate a strongly bent column.
    votes = set()
    for x, y in guides:
        if x in (0, left.length) and y in (0, right.length):
            votes.add((x == 0) != (y == 0))
    if len(guides) > 1 and all(x[0] < y[0] for x, y in pairwise(guides)):
        if all(x[1] > y[1] for x, y in pairwise(guides)):
            votes.add(True)
        if all(x[1] < y[1] for x, y in pairwise(guides)):
            votes.add(False)
    if len(votes) == 1:
        return votes.pop()
    if abs(direct - reverse) <= 8 * ulp(max(direct, reverse)):
        raise Failure("AMBIGUOUS_RAIL_ALIGNMENT", "Choose AS_AUTHORED or REVERSE_RIGHT")
    return reverse < direct


def _anchors(
    left: PathMeasure, right: PathMeasure, guides: list[tuple[float, float]]
) -> list[tuple[float, float]]:
    a, b = left.length, right.length
    if not left.closed:
        knots = [(0.0, 0.0)]
        for x, y in guides:
            if (x == 0) != (y == 0) or (x == a) != (y == b):
                raise Failure("INVALID_DIRECTION_GUIDE", "Match both endpoints at a cap")
            if (x, y) not in ((0, 0), (a, b)):
                knots.append((x, y))
        knots.append((a, b))
        if any(x[0] >= y[0] or x[1] >= y[1] for x, y in pairwise(guides)):
            raise Failure("CROSSING_DIRECTION_GUIDES", "Order distinct guides along both rails")
        return knots
    if not guides:
        return [(0.0, 0.0), (a, b)]
    # Unwrap one cycle from the first guide, then insert the authored left seam.
    u, v = guides[0]
    cycle = [(u + (x - u) % a, v + (y - v) % b) for x, y in guides] + [(u + a, v + b)]
    if any(x[0] >= y[0] or x[1] >= y[1] for x, y in pairwise(cycle)):
        raise Failure("CROSSING_DIRECTION_GUIDES", "Order guides consistently around one cycle")
    for (x, y), (xx, yy) in pairwise(cycle):
        if x <= a <= xx:
            phase = (y + (a - x) / (xx - x) * (yy - y)) % b
            break
    knots = sorted((x % a, (y - phase) % b) for x, y in guides if x % a)
    return [(0.0, phase), *((x, y + phase) for x, y in knots), (a, b + phase)]


def _breaks(metric: PathMeasure, start: float, end: float) -> list[float]:
    result = []
    for offset in (0.0, metric.length) if end > metric.length else (0.0,):
        lo = bisect_right(metric.cumulative, start - offset)
        hi = bisect_left(metric.cumulative, end - offset)
        result.extend((s + offset - start) / (end - start) for s in metric.cumulative[lo:hi])
    # At a cyclic seam an interior distance can round to the exact endpoint.
    return [t for t in result if 0 < t < 1]


def _sections(
    left: PathMeasure, right: PathMeasure, knots: list[tuple[float, float]]
) -> list[Section]:
    phase = knots[0][1]
    result = [Section(left.points[0], right.point_at(phase), 0.0, 0.0)]
    eps = 16 * max(ulp(left.length), ulp(right.length))
    for (x, y), (xx, yy) in pairwise(knots):
        if xx <= x or yy <= y:
            raise Failure("NON_MONOTONIC_CORRESPONDENCE", "Separate the guide endpoints")
        # Between consecutive rail vertices both boundaries and their midpoint are affine.
        values = sorted(_breaks(left, x, xx) + _breaks(right, y, yy))
        for t in [*values, 1.0]:
            along = xx if t == 1 else x + t * (xx - x)
            r = yy if t == 1 else y + t * (yy - y)
            if t != 1 and (along - result[-1].left_mm <= eps or xx - along <= eps):
                continue
            if len(result) >= MAX_POINTS:
                raise LimitError("Too many correspondence stations")
            end = left.closed and along == left.length
            section = Section(
                left.point_at(along),
                result[0].right
                if end
                else right.point_at(r % right.length if left.closed else r),
                along,
                right.length if end else r - phase,
            )
            # Centerline vertices use coordinate-wise join tolerance. Preserve authored knots.
            previous = result[-1]
            if section.midpoint.coincides(previous.midpoint):
                if (
                    max(along - previous.left_mm, section.right_mm - previous.right_mm)
                    > 4 * JOIN_TOLERANCE_MM
                ):
                    raise Failure(
                        "NON_MONOTONIC_CORRESPONDENCE", "Folded centerline. Adjust the guides"
                    )
                if t != 1:
                    continue
                if previous.left_mm == x:
                    raise Failure(
                        "NON_MONOTONIC_CORRESPONDENCE", "Separate the guide endpoints"
                    )
                result.pop()
            result.append(section)
    return result


def _check_cells(sections: list[Section], closed: bool, allow_tips: bool) -> float:
    sign = 0
    minimum = float("inf")
    for i, (a, b) in enumerate(pairwise(sections)):
        u, v = subtract(a.right, a.left), subtract(b.right, b.left)
        width = point_segment_distance(ORIGIN, u, v)
        minimum = min(minimum, width)
        tip = (i == 0 and a.left == a.right) or (i + 2 == len(sections) and b.left == b.right)
        if width <= JOIN_TOLERANCE_MM and not (tip and not closed and allow_tips):
            raise Failure(
                "COLLAPSED_CROSS_SECTION",
                "Separate rails or allow an exact end taper",
                measured=width,
            )
        for delta in (subtract(b.left, a.left), subtract(b.right, a.right)):
            for rung in (u, v):
                if rung == ORIGIN and tip:
                    continue
                turn = cross(delta, rung)
                if turn == 0 or (sign and (turn > 0) != (sign > 0)):
                    raise Failure(
                        "UNSUPPORTED_CORNER",
                        "Folded correspondence. Add guides or split the column",
                    )
                sign = turn
    return minimum


def _maximum_turn(metric: PathMeasure) -> float:
    points = metric.points
    wrap = (points[1],) if metric.closed else ()
    return max(
        (
            angle_between(subtract(b, a), subtract(c, b))
            for a, b, c in zip(points, points[1:], points[2:] + wrap, strict=False)
        ),
        default=0.0,
    )


@geo.guarded
def prepare(column: SatinColumn, options: SatinOptions = DEFAULTS) -> Correspondence:
    """Build reusable source correspondence in the authored left direction."""
    if not isinstance(column, SatinColumn):
        raise Failure("INVALID_SATIN_GEOMETRY", "Supply a SatinColumn")
    options = SatinOptions.model_validate(options)
    column = SatinColumn.model_validate(column)
    if options.closed_column_seam and not column.left_rail.closed:
        raise Failure("INVALID_SEAM", "A seam requires two closed rails")
    left = PathMeasure(column.left_rail, tolerance_mm=options.maximum_curve_deviation_mm)
    right = PathMeasure(column.right_rail, tolerance_mm=options.maximum_curve_deviation_mm)
    resolution = 16 * max(
        ulp(left.length),
        ulp(right.length),
        max(max(ulp(p.x), ulp(p.y)) for rail in (left, right) for p in rail.points),
    )
    if options.maximum_curve_deviation_mm < resolution:
        raise AccuracyError("Requested deviation is below coordinate resolution")
    if len(column.guides) * (len(left.points) + len(right.points)) > 5_000_000:
        raise LimitError(
            "Too many guide projection candidates. Simplify rails or use fewer guides"
        )
    lines = []
    for name, m in (("LEFT", left), ("RIGHT", right)):
        line = geo.sh.LineString(list(map(geo.xy, m.points)))
        if not line.is_simple:
            raise Failure("RAIL_SELF_INTERSECTION", "Remove the rail loop", rail=name)
        lines.append(line)
    if lines[0].intersects(lines[1]):
        hits = lines[0].intersection(lines[1])
        shared = {
            geo.xy(p)
            for p in (left.points[0], left.points[-1])
            if p in (right.points[0], right.points[-1])
        }
        if left.closed or any(
            part.geom_type != "Point" or part.coords[0] not in shared
            for part in geo.parts(hits)
        ):
            raise Failure("RAIL_CROSSING", "Rails must be disjoint except for end tapers")
    if left.closed:
        rings = [geo.sh.Polygon(line) for line in lines]
        if not (rings[0].contains(rings[1]) or rings[1].contains(rings[0])):
            raise Failure("INVALID_SATIN_GEOMETRY", "Use nested closed rails")
    tol = options.guide_projection_tolerance_mm
    guides = [
        (_project(left, g.start, "LEFT", tol), _project(right, g.end, "RIGHT", tol))
        for g in column.guides
    ]
    if (
        guides
        and not geo.sh.MultiLineString(
            [(geo.xy(left.point_at(x)), geo.xy(right.point_at(y))) for x, y in guides]
        ).is_simple
    ):
        raise Failure("CROSSING_DIRECTION_GUIDES", "Remove intersections between guides")
    reverse = bool(_align(left, right, guides, options))
    if reverse:
        right = PathMeasure(
            reverse_path(
                Polyline(
                    points=right.points[:-1] if right.closed else right.points,
                    closed=right.closed,
                )
            )
        )
        guides = [(x, right.length - y) for x, y in guides]
    if left.closed and not guides and options.rail_alignment_mode == "AUTO":
        try:
            if rings[0].contains(rings[1]):
                guides = [(0.0, right.closest(left.points[0], require_unique=True).along_mm)]
            else:
                guides = [(left.closest(right.points[0], require_unique=True).along_mm, 0.0)]
        except GeometryError as exc:
            raise Failure("AMBIGUOUS_RAIL_ALIGNMENT", "Supply a seam guide") from exc
    knots = _anchors(left, right, guides)
    sections = _sections(left, right, knots)
    minimum = _check_cells(sections, left.closed, options.allow_tapered_ends)
    centers = tuple(s.midpoint for s in sections)
    if not geo.sh.LineString(list(map(geo.xy, centers))).is_simple:
        raise Failure("NON_MONOTONIC_CORRESPONDENCE", "Centerline crosses itself. Add guides")
    center = PathMeasure(
        Polyline(points=centers[:-1] if left.closed else centers, closed=left.closed)
    )
    positions = [s.left_mm for s in sections]
    anchors = tuple(
        center.cumulative[bisect_left(positions, x)] for x, _ in guides[: len(column.guides)]
    )
    return Correspondence(
        tuple(sections),
        center.cumulative,
        anchors,
        left.closed,
        reverse,
        minimum,
        _maximum_turn(center),
        _maximum_turn(left),
        _maximum_turn(right),
    )
