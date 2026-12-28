import math

import pytest

from app.domain.geometry import (
    BoundingBox,
    LineSegment,
    ManualStitchPath,
    PolygonGeometry,
)
from app.geometry import bounds as bb
from app.geometry import primitives as v
from app.geometry.paths import polyline_length
from app.geometry.polygons import area
from app.geometry.precision import GeometryError
from app.geometry.transforms import Affine

from . import p

A = p(-1, -2)
B = p(2, 2)
ZERO = v.ORIGIN


def test_vectors() -> None:
    assert v.distance(A, B) == v.distance(B, A) == 5
    assert v.squared_distance(A, B) == 25
    assert v.midpoint(A, B) == p(0.5, 0)
    assert v.lerp(A, B, 0.25) == p(-0.25, -1)
    assert v.add(A, B) == p(1, 0)
    assert v.subtract(B, A) == p(3, 4)
    assert v.multiply(A, 2) == p(-2, -4)
    assert v.dot(A, B) == -6 and v.cross(A, B) == 2
    assert v.magnitude(v.normalize(A)) == pytest.approx(1)
    assert v.normalize(p(1e-300, 0)) == p(1, 0)
    assert v.perpendicular(A) == p(2, -1)
    assert v.perpendicular(A, clockwise=True) == p(-2, 1)
    assert v.angle_between(B, v.perpendicular(B)) == 90
    assert v.direction(p(0, -1)) == 270
    assert v.normalize_angle(-450) == 270
    assert v.normalize_angle(720) == 0
    assert v.angle_between(p(1, 0), p(1, 1e-14)) > 0


def test_undefined() -> None:
    for fn in (v.normalize, v.direction):
        with pytest.raises(GeometryError):
            fn(ZERO)
    with pytest.raises(GeometryError):
        v.project_line(A, B, B)
    with pytest.raises(GeometryError):
        v.angle_between(A, ZERO)
    assert v.closest_on_segment(A, B, B) == B
    assert v.point_segment_distance(A, B, B) == 5


@pytest.mark.parametrize("bad", [math.nan, math.inf, -math.inf, True, "0.2"])
def test_invalid(bad: float) -> None:
    with pytest.raises(GeometryError):
        v.normalize_angle(bad)
    with pytest.raises(GeometryError):
        Affine.translation(bad, 0)
    with pytest.raises(GeometryError):
        v.lerp(A, B, bad)


def test_projections() -> None:
    assert v.project_line(B, ZERO, p(1, 0)) == p(2, 0)
    assert v.closest_on_segment(B, ZERO, p(1, 0)) == p(1, 0)
    assert v.closest_on_segment(A, ZERO, p(1, 0)) == ZERO
    assert v.closest_on_segment(B, ZERO, p(3, 0)) == p(2, 0)
    assert v.orientation(ZERO, A, B) == 1
    assert v.orientation(ZERO, B, A) == -1
    assert v.orientation(ZERO, A, p(-2, -4)) == 0
    assert v.orientation(ZERO, p(1, 1), p(2, math.nextafter(2.0, 3.0))) == 1


def test_affine() -> None:
    assert Affine.rotation(90).apply(B) == p(-2, 2)
    assert Affine.rotation(90, B).apply(p(3, 2)) == p(2, 3)
    assert Affine.scale(2, -3).apply(A) == p(-2, 6)
    assert Affine.reflect_horizontal(1).apply(B) == p(2, 0)
    assert Affine.reflect_vertical(1).apply(B) == p(0, 2)
    assert Affine.translation(1, 2).then(Affine.scale(3)).apply(ZERO) == p(3, 6)
    with pytest.raises(GeometryError, match="singular"):
        Affine.scale(1, 0)
    with pytest.raises(GeometryError):
        Affine(1, 2, 2, 4)
    mapping = Affine.scale(2, 3).then(Affine.rotation(17, A)).then(Affine.translation(20, -7))
    assert v.distance(mapping.inverse().apply(mapping.apply(B)), B) < 1e-12
    assert Affine.scale(2).apply(LineSegment(start=ZERO, end=B)).end == p(4, 4)
    assert Affine.scale(2).apply(ManualStitchPath(positions=(B,))).positions == (p(4, 4),)


@pytest.mark.parametrize("angle", [0, 30, 90, 145, -270])
def test_rigid_invariants(angle: float, holed: PolygonGeometry) -> None:
    before = holed.model_dump_json()
    transform = Affine.translation(-11, 3).then(Affine.rotation(angle))
    result = transform.apply(holed)
    assert area(result) == pytest.approx(8400)
    assert len(result.holes) == 1
    assert v.distance(transform.apply(A), transform.apply(B)) == pytest.approx(5)
    assert polyline_length(result.exterior) == pytest.approx(400)
    assert before == holed.model_dump_json()


@pytest.mark.parametrize("k", [-2, 0.5, 3])
def test_scale(k: float, rectangle: PolygonGeometry) -> None:
    scaled = Affine.scale(k).apply(rectangle)
    assert area(scaled) == pytest.approx(5000 * k**2)
    assert polyline_length(scaled.exterior) == pytest.approx(300 * abs(k))


def test_bounds(negative: PolygonGeometry) -> None:
    b = bb.bounds(negative)
    assert b == BoundingBox(min_x=-15, min_y=-20, max_x=-5, max_y=-14)
    assert bb.center(b) == p(-10, -17)
    assert bb.width(b) == 10 and bb.height(b) == 6
    assert area(negative) == 60
    moved = bb.bounds(Affine.translation(10, 3).apply(negative))
    assert bb.intersection(b, moved) == bb.from_points([p(-5, -17), p(-5, -14)])
    assert bb.intersection(b, bb.from_points([ZERO])) is None
    assert bb.contains(bb.union(b, moved), moved)
    assert bb.contains(bb.expand(b, 2), p(-3, -12))
    assert not bb.contains(b, ZERO)
    with pytest.raises(GeometryError):
        bb.from_points([])
    with pytest.raises(ValueError):
        bb.expand(b, -4)
