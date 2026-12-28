"""Axis-aligned bounds in design millimeters."""

from collections.abc import Iterable

from app.domain.geometry import (
    BoundingBox,
    CubicBezierSegment,
    LineSegment,
    Point2D,
    PolygonGeometry,
    Polyline,
    QuadraticBezierSegment,
    Segment,
    VectorPath,
)

from .bezier import evaluate, extrema
from .precision import GeometryError, finite


def from_points(points: Iterable[Point2D]) -> BoundingBox:
    it = iter(points)
    p = next(it, None)
    if p is None:
        raise GeometryError("empty point set has no bounds")
    x1 = x2 = p.x
    y1 = y2 = p.y
    for p in it:
        x1, x2 = min(x1, p.x), max(x2, p.x)
        y1, y2 = min(y1, p.y), max(y2, p.y)
    return BoundingBox(min_x=x1, min_y=y1, max_x=x2, max_y=y2)


def bounds(g: Polyline | VectorPath | PolygonGeometry | Segment) -> BoundingBox:
    if isinstance(g, Polyline):
        return from_points(g.points)
    if isinstance(g, (LineSegment, QuadraticBezierSegment, CubicBezierSegment)):
        return from_points([g.start, g.end, *(evaluate(g, t) for t in extrema(g))])
    parts = g.segments if isinstance(g, VectorPath) else (g.exterior, *g.holes)
    box = bounds(parts[0])
    for part in parts[1:]:
        box = union(box, bounds(part))
    return box


def union(a: BoundingBox, b: BoundingBox) -> BoundingBox:
    return BoundingBox(
        min_x=min(a.min_x, b.min_x),
        min_y=min(a.min_y, b.min_y),
        max_x=max(a.max_x, b.max_x),
        max_y=max(a.max_y, b.max_y),
    )


def intersection(a: BoundingBox, b: BoundingBox) -> BoundingBox | None:
    x, y = max(a.min_x, b.min_x), max(a.min_y, b.min_y)
    u, v = min(a.max_x, b.max_x), min(a.max_y, b.max_y)
    if x > u or y > v:
        return None
    return BoundingBox(min_x=x, min_y=y, max_x=u, max_y=v)


def contains(box: BoundingBox, other: Point2D | BoundingBox) -> bool:
    if isinstance(other, Point2D):
        return box.min_x <= other.x <= box.max_x and box.min_y <= other.y <= box.max_y
    return intersection(box, other) == other


def width(box: BoundingBox) -> float:
    return finite(box.max_x - box.min_x)


def height(box: BoundingBox) -> float:
    return finite(box.max_y - box.min_y)


def center(box: BoundingBox) -> Point2D:
    return Point2D(x=box.min_x / 2 + box.max_x / 2, y=box.min_y / 2 + box.max_y / 2)


def expand(box: BoundingBox, margin_mm: float) -> BoundingBox:
    margin_mm = finite(margin_mm, "margin_mm")
    return BoundingBox(
        min_x=box.min_x - margin_mm,
        min_y=box.min_y - margin_mm,
        max_x=box.max_x + margin_mm,
        max_y=box.max_y + margin_mm,
    )
