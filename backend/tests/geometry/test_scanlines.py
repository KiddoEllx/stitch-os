import math

import pytest

from app.domain.geometry import PolygonGeometry
from app.geometry.polygons import offset
from app.geometry.precision import AccuracyError, GeometryError, LimitError
from app.geometry.scanlines import clip

from . import box, p


def test_horizontal_holes(holed: PolygonGeometry) -> None:
    rows = clip(holed, 0, 10)
    assert [r.index for r in rows] == list(range(11))
    assert [(s.start.x, s.end.x) for s in rows[5].segments] == [(0, 30), (70, 100)]
    assert sum(s.end.x - s.start.x for s in rows[3].segments) == 100
    assert rows[0].segments[0].start == p(0, 0)
    assert rows[-1].segments[-1].end == p(100, 100)
    assert rows == clip(holed, 360, 10)


def test_vertical_and_phase(rectangle: PolygonGeometry) -> None:
    rows = clip(rectangle, 90, 25)
    assert [r.index for r in rows] == [-4, -3, -2, -1, 0]
    assert rows[0].segments[0].start == p(100, 0)
    assert rows[0].segments[0].end == p(100, 50)
    phased = clip(rectangle, 180, 10, origin=p(3, 1), phase_mm=3)
    assert [r.segments[0].start.y for r in phased] == [48, 38, 28, 18, 8]
    assert phased[-1].segments[0].end == p(0, 8)


def test_vertex_contact_and_concavity(
    triangle: PolygonGeometry, concave: PolygonGeometry
) -> None:
    rows = clip(triangle, 0, 20)
    assert len(rows) == 2
    assert rows[1].segments[0].end == p(15, 20)
    assert clip(concave, 0, 1)[3].segments[0].end == p(2, 3)
    assert clip(concave, 0, 1)[1].segments[0].end == p(6, 1)
    assert clip([], 0, 1) == ()


@pytest.mark.parametrize(
    "angle", [0, 9, 15, 30, 45, 60, 77, 90, 120, 123.456, 180, 270, 359, -52.1]
)
def test_directed_containment(angle: float, holed: PolygonGeometry) -> None:
    rows = clip(holed, angle, 1)
    assert rows
    theta = math.radians(angle)
    x, y = math.cos(theta), math.sin(theta)
    previous = -math.inf
    for row in rows:
        assert row.index > previous
        previous = row.index
        last = -math.inf
        for s in row.segments:
            assert s.start != s.end
            assert s.start.x * x + s.start.y * y >= last - 1e-11
            last = s.end.x * x + s.end.y * y
            assert last > s.start.x * x + s.start.y * y
            # Independent square/void interval test. Intersect open x and y
            # parameter ranges to detect any entrance into the hole.
            low, high = 0.0, 1.0
            for a, b in [(s.start.x, s.end.x), (s.start.y, s.end.y)]:
                assert 0 <= a <= 100 and 0 <= b <= 100
                if a == b:
                    if not 30 < a < 70:
                        high = -1
                else:
                    left, right = sorted(((30 - a) / (b - a), (70 - a) / (b - a)))
                    low, high = max(low, left), min(high, right)
            assert high <= low + 1e-12
            for q in (s.start, s.end):
                assert -q.x * y + q.y * x == pytest.approx(row.index, abs=1e-10)


def test_multiple_regions(disconnected: tuple[PolygonGeometry, ...]) -> None:
    rows = clip(disconnected, 0, 2)
    assert rows == clip(disconnected[::-1], 0, 2)
    assert len(rows) == 3
    for row in rows:
        assert [(s.start.x, s.end.x) for s in row.segments] == [(0, 3), (10, 11)]
    assert clip(disconnected * 2, 0, 2) == rows


@pytest.mark.parametrize("bad", [0, -1, float("nan"), float("inf"), True])
def test_invalid(holed: PolygonGeometry, bad: float) -> None:
    with pytest.raises(GeometryError):
        clip(holed, 90, bad)


def test_limits_and_small_features(rectangle: PolygonGeometry) -> None:
    with pytest.raises(LimitError):
        clip(rectangle, 0, 1e-8)
    with pytest.raises(LimitError):
        clip(rectangle, 0, 10, max_lines=5)
    with pytest.raises(GeometryError):
        clip(rectangle, math.inf, 2)
    with pytest.raises(GeometryError):
        clip(rectangle, 0, 2, phase_mm=math.nan)
    tiny = box(0, 0, 1e-7, 10)
    assert clip(tiny, 0, 2)[2].segments[0].end.x == 1e-7
    assert len(offset(tiny, 1e-8, join="MITER")) == 1
    with pytest.raises(AccuracyError):
        clip(box(0, 0, 1, 1), 135, 1, origin=p(1e-10, 0))
