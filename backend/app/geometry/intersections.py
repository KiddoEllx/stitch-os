"""Exact line predicates and explicit point and interval results."""

from dataclasses import dataclass
from fractions import Fraction

from app.domain.geometry import Point2D, PolygonGeometry, Polyline

from . import _geos as _g
from ._geos import guarded
from .precision import DEFAULT_DEVIATION_MM, GeometryError
from .primitives import orientation


@dataclass(frozen=True, slots=True)
class Intersection:
    points: tuple[Point2D, ...] = ()
    overlaps: tuple[tuple[Point2D, Point2D], ...] = ()
    endpoint_contacts: tuple[Point2D, ...] = ()
    coincident_lines: bool = False

    @property
    def empty(self) -> bool:
        return not (self.points or self.overlaps or self.coincident_lines)


def _single(p: Point2D, ends: tuple[Point2D, ...]) -> Intersection:
    return Intersection((p,), endpoint_contacts=(p,) if p in ends else ())


def _between(p: Point2D, a: Point2D, b: Point2D) -> bool:
    return (
        min(a.x, b.x) <= p.x <= max(a.x, b.x)
        and min(a.y, b.y) <= p.y <= max(a.y, b.y)
        and orientation(a, b, p) == 0
    )


def _linear(
    a: Point2D, b: Point2D, c: Point2D, d: Point2D, first_finite: bool, second_finite: bool
) -> Intersection:
    ends = ((a, b) if first_finite else ()) + ((c, d) if second_finite else ())
    if (a == b and not first_finite) or (c == d and not second_finite):
        raise GeometryError("two distinct points define an infinite line")
    if a == b:
        return _single(a, ends) if _between(a, c, d) else Intersection()
    if c == d:
        on = _between(c, a, b) if first_finite else orientation(a, b, c) == 0
        return _single(c, ends) if on else Intersection()
    ax, ay, bx, by, cx, cy, dx, dy = map(Fraction, (a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y))
    ux, uy, vx, vy = bx - ax, by - ay, dx - cx, dy - cy
    det = ux * vy - uy * vx
    t = (cx - ax) * vy - (cy - ay) * vx
    u = (cx - ax) * uy - (cy - ay) * ux
    if det:
        if (first_finite and not 0 <= t / det <= 1) or (
            second_finite and not 0 <= u / det <= 1
        ):
            return Intersection()
        return _single(Point2D(x=float(ax + ux * t / det), y=float(ay + uy * t / det)), ends)
    if u:
        return Intersection()
    if not second_finite:
        return Intersection(coincident_lines=True)
    if not first_finite:
        return Intersection(overlaps=((c, d),))
    lo, hi = sorted((a, b), key=_g.xy)
    start, end = sorted((c, d), key=_g.xy)
    lo, hi = max(lo, start, key=_g.xy), min(hi, end, key=_g.xy)
    if _g.xy(lo) > _g.xy(hi):
        return Intersection()
    if lo == hi:
        return _single(lo, ends)
    return Intersection(overlaps=((lo, hi),))


def line_line(a: Point2D, b: Point2D, c: Point2D, d: Point2D) -> Intersection:
    return _linear(a, b, c, d, False, False)


def line_segment(a: Point2D, b: Point2D, c: Point2D, d: Point2D) -> Intersection:
    return _linear(a, b, c, d, False, True)


def segment_segment(a: Point2D, b: Point2D, c: Point2D, d: Point2D) -> Intersection:
    return _linear(a, b, c, d, True, True)


def _collect(result: _g.sh.Geometry, vertices: set[tuple[float, float]]) -> Intersection:
    hits = set()
    intervals = set()
    for part in _g.parts(result):
        if isinstance(part, _g.sh.Point):
            hits.add(part.coords[0])
        else:
            values = list(part.coords)
            for a, b in zip(values, values[1:], strict=False):
                if a != b:
                    intervals.add((min(a, b), max(a, b)))
    return Intersection(
        tuple(map(_g.point, sorted(hits))),
        tuple((_g.point(a), _g.point(b)) for a, b in sorted(intervals)),
        tuple(map(_g.point, sorted(hits & vertices))),
    )


def _probe(a: Point2D, b: Point2D) -> _g.sh.Geometry:
    return _g.sh.Point(_g.xy(a)) if a == b else _g.sh.LineString([_g.xy(a), _g.xy(b)])


@guarded
def segment_polyline(a: Point2D, b: Point2D, line: Polyline) -> Intersection:
    vertices = _g.coords(line, DEFAULT_DEVIATION_MM)
    return _collect(
        _probe(a, b).intersection(_g.sh.LineString(vertices)), {_g.xy(a), _g.xy(b), *vertices}
    )


@guarded
def segment_polygon(
    a: Point2D, b: Point2D, region: PolygonGeometry, tolerance_mm: float = DEFAULT_DEVIATION_MM
) -> Intersection:
    boundary = _g.polygon(region, tolerance_mm).boundary
    vertices = {v for ring in _g.parts(boundary) for v in ring.coords}
    return _collect(_probe(a, b).intersection(boundary), {_g.xy(a), _g.xy(b), *vertices})


@guarded
def polyline_polyline(a: Polyline, b: Polyline) -> Intersection:
    first, second = (_g.coords(line, DEFAULT_DEVIATION_MM) for line in (a, b))
    return _collect(
        _g.sh.LineString(first).intersection(_g.sh.LineString(second)), set(first + second)
    )
