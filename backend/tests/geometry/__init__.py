"""Shared test constructors for geometry fixtures."""

from app.domain.geometry import Point2D, PolygonGeometry, Polyline


def p(x: float, y: float) -> Point2D:
    return Point2D(x=x, y=y)


def box(x: float, y: float, w: float, h: float) -> PolygonGeometry:
    return polygon((x, y), (x + w, y), (x + w, y + h), (x, y + h))


def polygon(*points: tuple[float, float]) -> PolygonGeometry:
    return PolygonGeometry(
        exterior=Polyline(points=tuple(p(x, y) for x, y in points), closed=True)
    )
