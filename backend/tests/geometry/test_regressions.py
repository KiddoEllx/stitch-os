import pytest

from app.domain.geometry import (
    LineSegment,
    PolygonGeometry,
    Polyline,
    QuadraticBezierSegment,
    VectorPath,
)
from app.geometry import AccuracyError, Affine, LimitError, PathMeasure, flatten
from app.geometry.cleanup import resample_points
from app.geometry.polygons import area, validate_polygon
from app.geometry.scanlines import clip

from . import p


def test_straight_and_curved_flattening() -> None:
    from app.geometry.bezier import evaluate
    from app.geometry.primitives import point_segment_distance

    a, b = p(-2, -1), p(2, -1)
    straight = QuadraticBezierSegment(start=a, control=p(0, -1), end=b)
    assert flatten(straight).points == (a, b)
    arch = QuadraticBezierSegment(start=a, control=p(0, 5), end=b)
    for tol in (0.1, 0.05, 0.01):
        line = flatten(arch, tol)
        assert line.points[0] == a and line.points[-1] == b and not line.closed
        for i in range(101):
            q = evaluate(arch, i / 100)
            error = min(
                point_segment_distance(q, u, v)
                for u, v in zip(line.points, line.points[1:], strict=False)
            )
            assert error <= tol


def test_collapsed_detail_is_diagnosed() -> None:
    from app.geometry.polygons import boolean

    from . import box

    # The resulting sliver is real but schema 1 cannot store its short edges.
    with pytest.raises(AccuracyError, match="schema resolution"):
        boolean("INTERSECTION", [box(0, 0, 1, 1), box(1 - 1e-10, 0, 1, 1)])


def test_cumulative_resolution_and_corner_limits() -> None:
    with pytest.raises(AccuracyError, match="resolution"):
        PathMeasure(Polyline(points=(p(0, 0), p(1e16, 0), p(1e16, 0.25)), closed=False))
    path = Polyline(points=(p(0, 0), p(1, 1), p(2, 2), p(3, 1)), closed=False)
    with pytest.raises(LimitError, match="corner"):
        PathMeasure(path).resample(10, preserve_corners=True, max_points=2)


def test_almost_parallel_intersection(holed: PolygonGeometry) -> None:
    rotated = Affine.rotation(7).apply(holed)
    rows = clip(rotated, 98, 4)
    assert rows and any(len(row.segments) > 1 for row in rows)
    # 98 degrees is within one degree of a rotated edge.
    back = Affine.rotation(-7)
    for row in rows:
        for segment in row.segments:
            for q in (segment.start, segment.end):
                r = back.apply(q)
                assert -1e-11 <= r.x <= 100 + 1e-11 and -1e-11 <= r.y <= 100 + 1e-11


def test_repeated_and_fractional_grid() -> None:
    points = (p(0, 0), p(0, 0), p(0.3, 0), p(0.3, 0), p(0.9, 0))
    samples = resample_points(points, 0.1, preserve_corners=True)
    assert len(samples) == 10 and samples[3] == p(0.3, 0) and samples[-1] == points[-1]
    loop = resample_points((p(0, 0), p(1, 0), p(1, 1), p(0, 0)), 5, closed=True)
    assert loop == (p(0, 0),)
    m = PathMeasure(Polyline(points=points[1:3], closed=False))
    with pytest.raises(LimitError):
        m.resample(0.1, max_points=3)


def test_corner_preservation_ignores_adaptive_samples() -> None:
    curve = QuadraticBezierSegment(start=p(0, 0), control=p(1, 4), end=p(2, 0))
    path = VectorPath(
        segments=(curve, LineSegment(start=curve.end, end=p(3, -1))), closed=False
    )
    samples = PathMeasure(path).resample(100, preserve_corners=True)
    assert samples == (curve.start, curve.end, p(3, -1))


def test_tolerated_join_gaps() -> None:
    line1 = LineSegment(start=p(0, 0), end=p(1, 0))
    line2 = LineSegment(start=p(1 + 5e-10, 0), end=p(2, 0))
    path = VectorPath(segments=(line1, line2), closed=False)
    assert PathMeasure(path).length == 2
    with pytest.raises(AccuracyError):
        flatten(path, 1e-11)


def test_curved_boundary() -> None:
    curve = QuadraticBezierSegment(start=p(0, 0), control=p(1, 2), end=p(2, 0))
    ring = VectorPath(
        segments=(curve, LineSegment(start=curve.end, end=curve.start)), closed=True
    )
    region = PolygonGeometry(exterior=ring)
    assert not validate_polygon(region)
    assert area(region, 0.0001) == pytest.approx(4 / 3, abs=0.0002)
