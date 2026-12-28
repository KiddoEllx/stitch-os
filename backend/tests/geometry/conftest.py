"""Deterministic reference geometry in millimeters."""

import pytest

from app.domain.geometry import (
    CubicBezierSegment,
    PolygonGeometry,
    QuadraticBezierSegment,
    SatinColumn,
    VectorPath,
)

from . import box, p, polygon


@pytest.fixture
def rectangle() -> PolygonGeometry:
    return box(0, 0, 100, 50)


@pytest.fixture
def triangle() -> PolygonGeometry:
    return polygon((0, 0), (30, 0), (0, 40))


@pytest.fixture
def holed() -> PolygonGeometry:
    return PolygonGeometry(
        exterior=box(0, 0, 100, 100).exterior, holes=(box(30, 30, 40, 40).exterior,)
    )


@pytest.fixture
def concave() -> PolygonGeometry:
    return polygon((0, 0), (6, 0), (6, 2), (2, 2), (2, 6), (0, 6))


@pytest.fixture
def cubic() -> CubicBezierSegment:
    return CubicBezierSegment(
        start=p(0, 0), control1=p(0, 100), control2=p(100, 100), end=p(100, 0)
    )


@pytest.fixture
def crossed() -> PolygonGeometry:
    return polygon((0, 0), (8, 8), (0, 8), (8, 0))


@pytest.fixture
def disconnected() -> tuple[PolygonGeometry, ...]:
    return box(10, 0, 1, 4), box(0, 0, 3, 4)


@pytest.fixture
def negative() -> PolygonGeometry:
    return box(-15, -20, 10, 6)


@pytest.fixture
def rails(cubic: CubicBezierSegment) -> SatinColumn:
    right = QuadraticBezierSegment(start=p(0, -4), control=p(50, 70), end=p(100, -4))
    return SatinColumn(
        left_rail=VectorPath(segments=(cubic,), closed=False),
        right_rail=VectorPath(segments=(right,), closed=False),
    )
