import math

import pytest

from app.domain.geometry import (
    CubicBezierSegment,
    LineSegment,
    Polyline,
    QuadraticBezierSegment,
    SatinColumn,
    VectorPath,
)
from app.geometry import bezier as bz
from app.geometry.bounds import bounds
from app.geometry.paths import PathMeasure, flatten, path_length, reverse_path
from app.geometry.precision import AccuracyError, GeometryError, LimitError
from app.geometry.primitives import distance, point_segment_distance
from app.geometry.transforms import Affine

from . import p

Q = QuadraticBezierSegment(start=p(0, 0), control=p(5, 10), end=p(10, 0))
L = LineSegment(start=p(10, 0), end=p(10, -5))
MIX = VectorPath(segments=(Q, L), closed=False)


def test_quadratic() -> None:
    assert bz.evaluate(Q, 0.5) == p(5, 5)
    assert bz.derivative(Q, 0.5) == p(10, 0)
    assert bz.second_derivative(Q, 0.25) == p(0, -40)
    assert bz.tangent(Q, 0.5) == p(1, 0)
    assert bz.normal(Q, 0.5) == p(0, 1)
    assert bounds(Q).max_y == 5
    assert bounds(MIX).min_y == -5
    assert bounds(MIX).max_y == 5
    exact = 5 * math.sqrt(5) + 2.5 * math.asinh(2)
    assert abs(bz.arc_length(Q) - exact) < 0.001
    assert bz.second_derivative(L, 0) == p(0, 0)


def test_cubic(cubic: CubicBezierSegment) -> None:
    assert bz.evaluate(cubic, 0) == cubic.start
    assert bz.evaluate(cubic, 1) == cubic.end
    assert bz.evaluate(cubic, 0.5) == p(50, 75)
    assert bz.derivative(cubic, 0.5) == p(150, 0)
    assert bz.second_derivative(cubic, 0.5) == p(0, -600)
    assert bz.extrema(cubic) == (0.5,)
    assert bounds(cubic).max_y == 75
    # Speed is 300*(1-2t+2t^2), integrated length exactly 200 mm.
    errors = []
    for tol in (0.1, 0.01, 0.001):
        error = abs(bz.arc_length(cubic, tol) - 200)
        assert error <= tol
        errors.append(error)
    assert errors[2] < errors[1] < errors[0]


@pytest.mark.parametrize("t", [0.1, 0.31, 0.5, 0.89])
def test_de_casteljau(t: float, cubic: CubicBezierSegment) -> None:
    for curve in (Q, L, cubic):
        left, right = bz.split(curve, t)
        assert left.end == right.start == bz.evaluate(curve, t)
        assert bz.reverse(bz.reverse(curve)) == curve
        for u in (0, 0.1, 0.5, 1):
            assert distance(bz.evaluate(left, u), bz.evaluate(curve, t * u)) < 1e-12
            assert distance(bz.evaluate(right, u), bz.evaluate(curve, t + (1 - t) * u)) < 1e-12
            assert (
                distance(bz.evaluate(bz.reverse(curve), u), bz.evaluate(curve, 1 - u)) < 1e-12
            )
        assert bz.split(curve, 0) == (None, curve)
        assert bz.split(curve, 1) == (curve, None)


@pytest.mark.parametrize("tol", [0.1, 0.05, 0.01])
def test_flatten_accuracy(cubic: CubicBezierSegment, tol: float) -> None:
    points = bz.flatten_curve(cubic, tol)
    assert points[0] == cubic.start and points[-1] == cubic.end
    assert all(a.x < b.x for a, b in zip(points, points[1:], strict=False))
    # Independent Bernstein formula and monotonically increasing x.
    j = 0
    for i in range(501):
        t = i / 500
        q = p(100 * t * t * (3 - 2 * t), 300 * t * (1 - t))
        while j < len(points) - 2 and q.x > points[j + 1].x:
            j += 1
        assert point_segment_distance(q, points[j], points[j + 1]) <= tol
    flat = flatten(MIX, tol)
    assert flat.points[-2:] == (Q.end, L.end)
    assert flat.points[0] == Q.start


def test_difficult_curves() -> None:
    short = QuadraticBezierSegment(start=p(0, 0), control=p(0, 0), end=p(1e-7, 0))
    assert bz.flatten_curve(short) == (short.start, short.end)
    with pytest.raises(GeometryError):
        bz.tangent(short, 0)
    inflected = CubicBezierSegment(
        start=p(0, 0), control1=p(2, 50), control2=p(4, -50), end=p(6, 0)
    )
    assert len(bz.flatten_curve(inflected)) > 5
    assert bounds(inflected).max_y == pytest.approx(25 / math.sqrt(3))
    assert bounds(inflected).min_y == pytest.approx(-25 / math.sqrt(3))
    with pytest.raises(AccuracyError, match="depth"):
        bz.flatten_curve(inflected, 0.001, max_depth=1)
    with pytest.raises(AccuracyError):
        bz.arc_length(Q, 1e-30)
    with pytest.raises(LimitError):
        flatten(MIX, max_depth=0)
    # Collinear controls past the finite chord must not collapse to one chord.
    back = QuadraticBezierSegment(start=p(0, 0), control=p(20, 0), end=p(1, 0))
    assert max(q.x for q in bz.flatten_curve(back)) > 10
    assert bz.arc_length(back) > 19


@pytest.mark.parametrize("bad", [-1, 0, math.nan, math.inf, False])
def test_invalid_tolerance(bad: float) -> None:
    with pytest.raises(GeometryError):
        bz.flatten_curve(Q, bad)
    with pytest.raises(GeometryError):
        PathMeasure(MIX, length_error_mm=bad)
    with pytest.raises(GeometryError):
        PathMeasure(MIX).resample(bad)
    with pytest.raises(GeometryError):
        bz.evaluate(Q, 2 if bad == 0 else bad)


def test_arclength_index() -> None:
    line = Polyline(points=[p(0, 0), p(3, 0), p(3, 4)], closed=False)
    m = PathMeasure(line)
    assert m.cumulative == (0, 3, 7)
    assert m.point_at(5) == p(3, 2)
    assert m.at_fraction(0.5) == p(3, 0.5)
    assert m.tangent(3) == p(0, 1) and m.normal(7) == p(-1, 0)
    assert m.subsection(2, 5) == (p(2, 0), p(3, 0), p(3, 2))
    assert m.split(3) == ((p(0, 0), p(3, 0)), (p(3, 0), p(3, 4)))
    assert m.split(0)[0] == (p(0, 0),)
    nearest = m.closest(p(4, 1))
    assert (nearest.point, nearest.distance_mm, nearest.along_mm) == (p(3, 1), 1, 4)
    assert m.resample(2) == (p(0, 0), p(2, 0), p(3, 1), p(3, 3), p(3, 4))
    assert m.resample(10) == (p(0, 0), p(3, 4))
    assert m.resample(10, preserve_corners=True) == line.points
    with pytest.raises(GeometryError):
        m.point_at(8)
    with pytest.raises(GeometryError):
        m.subsection(6, 1)
    with pytest.raises(LimitError):
        m.resample(0.001, max_points=5)


def test_closed_path() -> None:
    line = Polyline(points=(p(0, 0), p(3, 0), p(3, 4)), closed=True)
    m = PathMeasure(line)
    assert m.length == 12
    assert len(m.resample(3)) == 4
    assert m.resample(3)[:3] == (p(0, 0), p(3, 0), p(3, 3))
    assert distance(m.resample(3)[-1], p(1.8, 2.4)) < 1e-14
    assert m.resample(15) == (line.points[0],)
    assert m.point_at(12) == line.points[0]
    dual = VectorPath(segments=(Q, LineSegment(start=Q.end, end=Q.start)), closed=True)
    flat = flatten(dual, 100)
    assert flat.closed and len(flat.points) >= 3 and flat.points[-1] != flat.points[0]
    for path in (line, dual, MIX):
        assert reverse_path(reverse_path(path)) == path
        assert path_length(path) == pytest.approx(path_length(reverse_path(path)))


def test_nonuniform_curve_parameter() -> None:
    curve = QuadraticBezierSegment(start=p(0, 0), control=p(0, 0), end=p(10, 0))
    m = PathMeasure(VectorPath(segments=(curve,), closed=False))
    assert bz.evaluate(curve, 0.5).x == 2.5
    assert m.at_fraction(0.5).x == 5


def test_independent_rails(rails: SatinColumn) -> None:
    result = Affine.rotation(90).apply(rails)
    left, right = PathMeasure(result.left_rail), PathMeasure(result.right_rail)
    assert left.length == pytest.approx(200, abs=0.001)
    assert 100 < right.length < left.length
    assert len(left.resample(3)) > len(right.resample(3))
    assert left.points[0] == p(0, 0) and right.points[0] == p(4, 0)
    assert flatten(rails.right_rail).points[-1] == p(100, -4)
