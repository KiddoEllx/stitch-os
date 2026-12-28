import math
from itertools import pairwise

import pytest

from app.domain.geometry import (
    CubicBezierSegment,
    Point2D,
    Polyline,
    QuadraticBezierSegment,
    VectorPath,
)
from app.domain.parameters import TripleRunningParameters
from app.engines.running_stitch import (
    Distribution,
    RunningOptions,
    Status,
    generate,
    generate_points,
)
from app.geometry import PathMeasure

from . import lengths, line, p, positions, rectangle, single


def test_a_line() -> None:
    result = generate(line(100), single(), options=RunningOptions(maximum_stitch_length_mm=2.5))
    assert lengths(result) == [2.5] * 40
    assert positions(result) == [p(i * 2.5) for i in range(41)]
    assert result.statistics.movement_length_mm == result.statistics.path_length_mm == 100
    assert result.statistics.average_length_mm == 2.5
    assert result.statistics.deviation_bound_mm == 0


def test_b_distribution() -> None:
    for mode, expected in [
        (Distribution.BALANCED, [2.5] * 4),
        (Distribution.FIXED_INTERVAL, [3, 3, 3, 1]),
    ]:
        opts = RunningOptions(
            stitch_distribution_mode=mode,
            maximum_stitch_length_mm=3,
            redistribute_short_stitches=False,
        )
        assert lengths(generate(line(10), single(3), options=opts)) == expected


@pytest.mark.parametrize("repeat", [1, 3, 5])
def test_c_d_rectangle(repeat: int) -> None:
    params = (
        single()
        if repeat == 1
        else TripleRunningParameters(stitch_length_mm=2.5, repeat_count=repeat)
    )
    result = generate(rectangle, params)
    points = positions(result)
    stats = result.statistics
    assert len(points) - 1 == stats.stitch_count == 56 * repeat
    assert stats.single_stitch_count == 56
    assert stats.path_length_mm == 140
    assert stats.movement_length_mm == 140 * repeat
    assert stats.detected_corners == stats.preserved_corners == 4
    assert all(corner in points for corner in rectangle.points)
    assert points[0] == points[-1] == p(0)
    assert lengths(result) == [2.5] * (56 * repeat)


def test_e_right_angle() -> None:
    path = Polyline(points=(p(0), p(10), p(10, 10)), closed=False)
    result = generate(path, single(3))
    points = positions(result)
    assert len(points) == 9 and points[4] == p(10)
    assert all(a.y == b.y or a.x == b.x for a, b in pairwise(points))
    assert result.statistics.preserved_corners == 1


def test_f_short_path() -> None:
    opts = RunningOptions(minimum_stitch_length_mm=1)
    result = generate(line(0.5), single(), options=opts)
    assert lengths(result) == [0.5] and result.status == Status.WARNING
    (issue,) = result.diagnostics
    assert issue.code == "SHORT_STITCH" and issue.stitch_index == 0
    assert issue.measured_mm == 0.5 and issue.constraint_mm == 1
    assert result.statistics.short_stitch_warnings == 1
    strict = generate(
        line(0.5),
        single(),
        options=RunningOptions(minimum_stitch_length_mm=1, strict_minimum=True),
    )
    assert strict.diagnostics[0].code == "MINIMUM_LENGTH_CONFLICT"
    assert not strict.commands and strict.statistics is None


@pytest.mark.parametrize("count", [0, 1, 3])
def test_g_zero(count: int) -> None:
    result = generate_points([p(0)] * count, single(), closed=False)
    assert result.status == Status.ERROR and not result.commands
    assert result.diagnostics[0].code == ("ZERO_LENGTH_PATH" if count else "EMPTY_PATH")


def chord_gap(x: float, y: float, a: Point2D, b: Point2D) -> float:
    dx, dy = b.x - a.x, b.y - a.y
    t = max(0, min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)))
    return math.hypot(x - a.x - t * dx, y - a.y - t * dy)


@pytest.mark.parametrize("tolerance", [0.1, 0.05, 0.01])
def test_h_inflected_cubic(tolerance: float) -> None:
    curve = CubicBezierSegment(start=p(0), control1=p(0, 10), control2=p(10, -10), end=p(10))
    opts = RunningOptions(maximum_stitch_length_mm=2.5, maximum_curve_deviation_mm=tolerance)
    result = generate(curve, single(), options=opts)
    points = positions(result)
    assert points[0] == curve.start and points[-1] == curve.end
    assert max(lengths(result)) <= 2.5
    assert len(points) > 1 + math.ceil(result.statistics.path_length_mm / 2.5)
    assert len(points) < len(PathMeasure(VectorPath(segments=(curve,), closed=False)).points)
    # Independent Bernstein samples. The midpoint alone lies on the end chord.
    peak = 0.0
    for i in range(2001):
        t = i / 2000
        x = 10 * t * t * (3 - 2 * t)
        y = 30 * (1 - t) * t * (1 - 2 * t)
        peak = max(peak, min(chord_gap(x, y, a, b) for a, b in pairwise(points)))
    assert 0 < peak <= result.statistics.deviation_bound_mm <= tolerance


@pytest.mark.parametrize("reverse", [False, True])
def test_i_curved_loop(reverse: bool) -> None:
    path = VectorPath(
        segments=(
            QuadraticBezierSegment(start=p(0), control=p(3, 6), end=p(6)),
            QuadraticBezierSegment(start=p(6), control=p(3, -6), end=p(0)),
        ),
        closed=True,
    )
    opts = RunningOptions(reverse_direction=reverse)
    result = generate(path, single(), options=opts)
    points = positions(result)
    assert points[0] == points[-1] == p(0) and points.count(p(0)) == 2
    assert (points[1].y < 0) == reverse
    assert max(lengths(result)) <= 2.5
    assert result.statistics.deviation_bound_mm <= 0.05


def test_j_negative() -> None:
    path = Polyline(points=(p(-10, -5), p(-4, -5), p(-4, -1)), closed=False)
    result = generate(path, single(2))
    assert lengths(result) == [2] * 5
    assert positions(result)[0] == p(-10, -5) and result.final_position == p(-4, -1)
    box = result.statistics.bounds
    assert (box.min_x, box.min_y, box.max_x, box.max_y) == (-10, -5, -4, -1)


def test_k_triple() -> None:
    result = generate(line(4), TripleRunningParameters(stitch_length_mm=2, repeat_count=3))
    assert positions(result) == [p(i) for i in (0, 2, 0, 2, 4, 2, 4)]
    assert lengths(result) == [2] * 6


@pytest.mark.parametrize("target", [1e-310, 1e-12, 0.1])
def test_l_limits(target: float) -> None:
    result = generate(
        line(100), single(target), options=RunningOptions(maximum_generated_stitches=10)
    )
    assert result.status == Status.ERROR and not result.commands
    assert result.diagnostics[0].code == "GENERATION_LIMIT_EXCEEDED"
