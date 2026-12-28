"""Explicit point filtering and simplification. Originals remain unchanged."""

from collections.abc import Sequence
from itertools import pairwise

from app.domain.geometry import Point2D, Polyline

from . import _geos as _g
from ._geos import guarded
from .paths import PathMeasure
from .precision import DEFAULT_DEVIATION_MM, GeometryError, positive
from .primitives import distance, orientation


def deduplicate(points: Sequence[Point2D], *, closed: bool = False) -> tuple[Point2D, ...]:
    result = []
    for p in points:
        if not result or p != result[-1]:
            result.append(p)
    if closed and len(result) > 1 and result[0] == result[-1]:
        result.pop()
    return tuple(result)


def resample_points(
    points: Sequence[Point2D],
    spacing_mm: float,
    *,
    closed: bool = False,
    preserve_corners: bool = False,
) -> tuple[Point2D, ...]:
    """Opt in to removing exact duplicate vertices before measuring raw input."""
    line = Polyline(points=deduplicate(points, closed=closed), closed=closed)
    return PathMeasure(line).resample(spacing_mm, preserve_corners=preserve_corners)


def short_edges(
    points: Sequence[Point2D], threshold_mm: float, *, closed: bool = False
) -> tuple[int, ...]:
    positive(threshold_mm, "threshold_mm")
    vertices = tuple(points)
    if closed:
        vertices += vertices[:1]
    return tuple(
        i for i, (a, b) in enumerate(pairwise(vertices)) if distance(a, b) <= threshold_mm
    )


def _redundant(a: Point2D, b: Point2D, c: Point2D) -> bool:
    return (
        min(a.x, c.x) <= b.x <= max(a.x, c.x)
        and min(a.y, c.y) <= b.y <= max(a.y, c.y)
        and orientation(a, b, c) == 0
    )


def remove_collinear(path: Polyline) -> Polyline:
    kept = []
    for p in path.points:
        while len(kept) > 1 and _redundant(kept[-2], kept[-1], p):
            kept.pop()
        kept.append(p)
    if path.closed:
        while len(kept) > 3 and _redundant(kept[-2], kept[-1], kept[0]):
            kept.pop()
        if len(kept) > 3 and _redundant(kept[-1], kept[0], kept[1]):
            kept.pop(0)
    return Polyline(points=kept, closed=path.closed)


@guarded
def self_intersects(path: Polyline) -> bool:
    return not _g.sh.LineString(_g.coords(path, DEFAULT_DEVIATION_MM)).is_simple


@guarded
def simplify(
    path: Polyline, tolerance_mm: float, *, preserve_topology: bool = True
) -> Polyline:
    positive(tolerance_mm)
    vertices = _g.coords(path, tolerance_mm)
    shape = _g.sh.Polygon(vertices) if path.closed else _g.sh.LineString(vertices)
    if not shape.is_valid:
        raise GeometryError(_g.sh.is_valid_reason(shape))
    result = shape.simplify(tolerance_mm, preserve_topology=preserve_topology)
    if (
        result.is_empty
        or result.geom_type != shape.geom_type
        or (path.closed and result.interiors)
    ):
        raise GeometryError("simplification changed the path into an incompatible result")
    return _g.polyline(
        result.exterior.coords[:-1] if path.closed else result.coords, path.closed
    )
