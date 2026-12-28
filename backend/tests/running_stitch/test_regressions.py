import math
import random

import pytest

from app.domain.geometry import (
    CubicBezierSegment,
    LineSegment,
    Polyline,
    QuadraticBezierSegment,
    VectorPath,
)
from app.engines.running_stitch import RunningOptions, Status, generate
from app.geometry import PathMeasure
from app.geometry.primitives import closest_on_segment, point_segment_distance

from . import lengths, line, p, positions, single


def test_geometry_distance_only() -> None:
    a, b = p(1, 1), p(4, 5)
    for x in range(-2, 7):
        for y in range(-2, 7):
            q = closest_on_segment(p(x, y), a, b)
            assert point_segment_distance(p(x, y), a, b) == pytest.approx(
                math.hypot(q.x - x, q.y - y)
            )
    assert closest_on_segment(p(12, -1), p(40), p(0)) == p(12)
    assert closest_on_segment(p(-1, 12), p(0, 40), p(0)) == p(0, 12)
    assert PathMeasure(Polyline(points=(p(0), p(100)), closed=False)).point_at(27.5) == p(27.5)


def test_binary_maximum_vs_target() -> None:
    assert len(generate(line(1), single(0.1)).commands) == 10
    opts = RunningOptions(maximum_stitch_length_mm=0.1)
    result = generate(line(1), single(0.1), options=opts)
    assert max(lengths(result)) <= 0.1 and len(result.commands) == 11
    limited = generate(
        line(1),
        single(0.1),
        options=RunningOptions(maximum_stitch_length_mm=0.1, maximum_generated_stitches=10),
    )
    assert limited.status == Status.ERROR and not limited.commands


def test_midpoint_is_insufficient() -> None:
    curve = CubicBezierSegment(start=p(0), control1=p(0, 10), control2=p(10, -10), end=p(10))
    r = generate(curve, single(20))
    assert len(r.commands) > 2 and r.statistics.deviation_bound_mm <= 0.05
    assert any(c.target.y > 2 for c in r.commands) and any(c.target.y < -2 for c in r.commands)


def test_closed_with_relocated_curved_seam() -> None:
    curve = VectorPath(
        segments=(
            QuadraticBezierSegment(start=p(0), control=p(2, 4), end=p(4)),
            QuadraticBezierSegment(start=p(4), control=p(2, -4), end=p(0)),
        ),
        closed=True,
    )
    opts = RunningOptions(projection_limit_mm=0.2)
    result = generate(curve, single(2), entry=p(2, 2.1), options=opts)
    assert positions(result)[0] == result.final_position == p(2, 2)
    assert max(lengths(result)) <= 2
    assert result.statistics.preserved_corners == 2


def test_gaps_in_straight_vector() -> None:
    path = VectorPath(
        segments=(line(2), LineSegment(start=p(2 + 5e-10), end=p(4))), closed=False
    )
    result = generate(path, single(2))
    assert 0 < result.statistics.deviation_bound_mm < 1e-9
    assert positions(result) == [p(0), p(2), p(4)]


def test_closed_without_corner_anchors() -> None:
    shape = Polyline(points=[p(0), p(1), p(1, 1), p(0, 1)], closed=True)
    opts = RunningOptions(preserve_corners=False, maximum_curve_deviation_mm=2)
    result = generate(shape, single(100), options=opts)
    assert len(lengths(result)) == 3
    assert result.initial_position == result.final_position == p(0)


def test_seeded_path_invariants() -> None:
    rng = random.Random(14)
    for i in range(300):
        path = Polyline(
            points=tuple(
                p(rng.uniform(-20, 20), rng.uniform(-20, 20))
                for _ in range(rng.randrange(3, 10))
            ),
            closed=bool(i % 2),
        )
        target = rng.uniform(1.5, 5)
        options = RunningOptions(
            reverse_direction=bool(i % 3),
            maximum_stitch_length_mm=target,
            minimum_stitch_length_mm=target / 2,
            preserve_corners=bool(i % 4),
            stitch_distribution_mode="BALANCED" if i % 5 else "FIXED_INTERVAL",
        )
        result = generate(path, single(target), options=options)
        assert max(lengths(result)) <= target
        assert result.statistics.deviation_bound_mm <= options.maximum_curve_deviation_mm
        if path.closed:
            assert result.final_position == result.initial_position == path.points[0]
        else:
            endpoints = (path.points[0], path.points[-1])
            assert (result.initial_position, result.final_position) == (
                endpoints[::-1] if options.reverse_direction else endpoints
            )
        if options.preserve_corners:
            assert result.statistics.detected_corners == result.statistics.preserved_corners
