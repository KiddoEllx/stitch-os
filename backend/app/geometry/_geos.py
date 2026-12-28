"""Internal planar adapter. Backend geometry types never enter domain objects."""

from collections.abc import Callable, Iterable, Iterator, Sequence
from functools import wraps
from typing import ParamSpec, TypeVar

import shapely as sh
from shapely.errors import GEOSException

from app.domain.geometry import Path, Point2D, PolygonGeometry, Polyline

from .paths import flatten
from .precision import MAX_POINTS, AccuracyError, GeometryError, LimitError, positive

P = ParamSpec("P")
R = TypeVar("R")
Regions = PolygonGeometry | Sequence[PolygonGeometry]
XY = tuple[float, float]


def guarded(fn: Callable[P, R]) -> Callable[P, R]:
    @wraps(fn)
    def call(*args: P.args, **kwargs: P.kwargs) -> R:
        try:
            return fn(*args, **kwargs)
        except GEOSException as exc:
            raise GeometryError(f"{fn.__name__}: {exc}") from exc

    return call


def xy(p: Point2D) -> XY:
    return p.x, p.y


def point(pair: XY) -> Point2D:
    return Point2D(x=pair[0], y=pair[1])


def coords(path: Path, tol: float) -> list[XY]:
    line = flatten(path, tol)
    result = list(map(xy, line.points))
    if line.closed:
        result.append(result[0])
    return result


def polygon(region: PolygonGeometry, tol: float, *, check: bool = True) -> sh.Polygon:
    result = sh.Polygon(coords(region.exterior, tol), [coords(h, tol) for h in region.holes])
    if check and not result.is_valid:
        raise GeometryError(f"invalid polygon: {sh.is_valid_reason(result)}")
    return result


def union(regions: Regions, tol: float) -> sh.Geometry:
    positive(tol)
    if isinstance(regions, PolygonGeometry):
        return polygon(regions, tol)
    return sh.union_all([polygon(r, tol) for r in regions])


def parts(g: sh.Geometry) -> Iterator[sh.Geometry]:
    if g.is_empty:
        return
    if hasattr(g, "geoms"):
        for item in g.geoms:
            yield from parts(item)
    else:
        yield g


def _ring(ring: sh.LinearRing, ccw: bool) -> tuple[XY, ...]:
    values = list(ring.coords)[:-1]
    if ring.is_ccw != ccw:
        values.reverse()
    start = min(range(len(values)), key=values.__getitem__)
    return tuple(values[start:] + values[:start])


def polyline(values: Iterable[XY], closed: bool) -> Polyline:
    try:
        return Polyline(points=tuple(map(point, values)), closed=closed)
    except ValueError as exc:
        raise AccuracyError("operation produced vertices below schema resolution") from exc


def regions(g: sh.Geometry) -> tuple[PolygonGeometry, ...]:
    ordered = []
    size = 0
    for item in parts(g):
        if isinstance(item, sh.Polygon):
            size += int(sh.get_num_coordinates(item))
            if size > MAX_POINTS:
                raise LimitError("polygon output exceeds vertex budget")
            shell = _ring(item.exterior, True)
            holes = tuple(sorted(_ring(h, False) for h in item.interiors))
            ordered.append((shell, holes))
    return tuple(
        PolygonGeometry(
            exterior=polyline(shell, True), holes=tuple(polyline(h, True) for h in holes)
        )
        for shell, holes in sorted(ordered)
    )
