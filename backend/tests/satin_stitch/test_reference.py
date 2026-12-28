from itertools import pairwise
from math import hypot, pi, sqrt

import pytest

from app.domain.geometry import Polyline
from app.engines.satin_stitch import SatinStitchResult, Status, column_from_rails, generate
from app.geometry import reverse_path

from . import circle, curved, lengths, line, opts, p, params, positions, straight


def failure(result: SatinStitchResult, code: str) -> None:
    assert result.status == Status.ERROR
    assert result.commands == () and result.statistics is None
    assert result.diagnostics[0].code == code


def test_a_straight() -> None:
    r = generate(straight(), params(), options=opts())
    assert r.status == Status.SUCCESS
    assert r.initial_position == p(0)
    assert r.final_position == p(20)
    assert lengths(r) == pytest.approx([sqrt(16.04)] * 100)
    for i, point in enumerate(positions(r)):
        assert point.x == pytest.approx(i / 5) and point.y == (i % 2) * 4
    stats = r.statistics
    assert stats.stitch_count == stats.traversal_count == 100
    assert stats.movement_length_mm == pytest.approx(100 * sqrt(16.04))
    assert stats.left_length_mm == stats.right_length_mm == stats.centerline_length_mm == 20
    assert stats.minimum_width_mm == stats.average_width_mm == stats.maximum_width_mm == 4
    assert stats.average_length_mm == pytest.approx(sqrt(16.04))
    assert stats.reference_pitch_mm == pytest.approx(0.4)
    assert stats.left_pitch.count == 50 and stats.right_pitch.count == 49
    assert stats.right_pitch.average_mm == pytest.approx(0.4)
    assert stats.reference_advances.average_mm == pytest.approx(0.2)
    assert stats.initial_position == p(0) and stats.final_position == p(20)
    assert stats.bounds.max_y == 4 and stats.bounds.min_x == 0
    assert r == generate(straight(), params(), options=opts())


def test_b_reversed_rail() -> None:
    shape = straight()
    flipped = column_from_rails(shape.left_rail, reverse_path(shape.right_rail))
    r = generate(flipped, params(), options=opts())
    assert r.commands == generate(shape, params(), options=opts()).commands
    assert r.correspondence.right_reversed
    assert r.diagnostics[0].code == "RIGHT_RAIL_REVERSED"


def test_c_segmentation() -> None:
    right = Polyline(
        points=tuple(p(x, 4) for x in (0, 1, 1.125, 3, 7, 13.57, 18, 20)), closed=False
    )
    shape = column_from_rails(straight().left_rail, right)
    r = generate(shape, params(), options=opts())
    assert len(r.commands) == 100
    for i, q in enumerate(positions(r)):
        assert q.x == pytest.approx(i / 5) and q.y == 4 * (i % 2)


def test_d_widening() -> None:
    shape = column_from_rails(straight().left_rail, line(p(0, 2), p(20, 6)))
    r = generate(shape, params(), options=opts())
    m = r.correspondence
    assert r.statistics.centerline_length_mm == pytest.approx(sqrt(404))
    assert len(r.commands) == 101
    for i in range(11):
        section = m.at(m.length_mm * i / 10)
        assert section.width_mm == pytest.approx(2 + 0.4 * i)
        assert section.left.x == pytest.approx(section.right.x)
        assert section.direction == p(0, 1)
    assert r.statistics.average_width_mm == pytest.approx(4)
    for q in positions(r):
        assert q.y == pytest.approx(0) or q.y == pytest.approx(2 + q.x / 5)


def test_e_ring() -> None:
    r = generate(
        column_from_rails(circle(20), circle(25)),
        params(),
        options=opts(minimum_pitch_ratio=0.95, maximum_pitch_ratio=1.05),
    )
    points = positions(r)
    assert points[0] == points[-1] == p(20)
    assert len(r.commands) == 708
    assert r.statistics.centerline_length_mm / (2 * pi) == pytest.approx(22.5, abs=0.001)
    assert r.statistics.left_pitch.average_mm < 0.4 < r.statistics.right_pitch.average_mm
    assert {d.code for d in r.diagnostics} == {
        "INNER_RAIL_CONGESTION",
        "OUTER_RAIL_SPACING_EXCEEDED",
        "DENSITY_CONFLICT",
    }
    # Independently check the closest radius on each entire segment against
    # the polygonal inner boundary's inscribed radius.
    for a, b in pairwise(points):
        dx, dy = b.x - a.x, b.y - a.y
        t = min(1, max(0, -(a.x * dx + a.y * dy) / (dx * dx + dy * dy)))
        assert hypot(a.x + t * dx, a.y + t * dy) >= 19.998
    assert r.correspondence.turn_deg(0) == pytest.approx(360 / 256)
    assert r.correspondence.maximum_turn_deg == pytest.approx(360 / 256)


def test_f_cubic() -> None:
    r = generate(curved(), params(), options=opts())
    assert len(r.commands) == 108
    assert max(lengths(r)) < 5
    m = r.correspondence
    assert len(m.guide_distances) == 1
    guide = m.at(m.guide_distances[0])
    assert guide.left.x == pytest.approx(10) and guide.right.y == pytest.approx(4)
    assert all(
        a.left_mm < b.left_mm and a.right_mm < b.right_mm for a, b in pairwise(m.sections)
    )
    for a, b in pairwise(positions(r)):
        for i in range(11):
            x = a.x + (b.x - a.x) * i / 10
            y = a.y + (b.y - a.y) * i / 10
            lo, hi = 0.0, 1.0
            for _ in range(42):
                t = (lo + hi) / 2
                if 18 * t + 6 * t * t - 4 * t**3 < x:
                    lo = t
                else:
                    hi = t
            lower = 18 * t * (1 - t) * (1 - 2 * t)
            assert lower - 0.01 <= y <= lower + 4.01


def test_g_guides() -> None:
    a = straight()
    guides = (line(p(4), p(6, 4)), line(p(12), p(10, 4)))
    shape = column_from_rails(a.left_rail, a.right_rail, guides)
    result = generate(shape, params(), options=opts())
    positions(result)
    m = result.correspondence
    assert m.guide_distances == pytest.approx([5, 11])
    for s, guide in zip(m.guide_distances, guides, strict=True):
        section = m.at(s)
        assert section.left == guide.start and section.right == guide.end
    assert m.at(8).left == p(8) and m.at(8).right == p(8, 4)
    assert m.tangent(8) == p(1)


def test_h_crossing_guides() -> None:
    a = straight()
    guides = (line(p(4), p(14, 4)), line(p(12), p(10, 4)))
    shape = column_from_rails(a.left_rail, a.right_rail, guides)
    failure(generate(shape, params()), "CROSSING_DIRECTION_GUIDES")


def test_i_split() -> None:
    shape = straight(8)
    r = generate(shape, params(maximum=3, split=3), options=opts())
    baseline = generate(shape, params(), options=opts())
    assert r.statistics.additional_split_count == 200 and r.statistics.traversal_count == 100
    assert lengths(r) == pytest.approx([sqrt(64.04) / 3] * 300)
    assert r.commands[2::3] == baseline.commands
    assert max(lengths(r)) <= 3
    failure(generate(shape, params(maximum=3)), "SPLIT_SATIN_REQUIRED")


def test_j_compensation() -> None:
    shape = straight()
    snapshot = shape.model_dump_json()
    r = generate(shape, params(comp=0.2), options=opts())
    assert r.statistics.compensated_positions == 101
    assert r.initial_position == p(0, -0.2) and r.commands[0].target == p(0.2, 4.2)
    assert r.statistics.bounds.max_y - r.statistics.bounds.min_y == pytest.approx(4.4)
    assert r.statistics.minimum_width_mm == 4
    assert lengths(r) == pytest.approx([hypot(4.4, 0.2)] * 100)
    assert shape.model_dump_json() == snapshot


def test_k_narrow() -> None:
    r = generate(straight(0.1), params(), options=opts(minimum_preferred_stitch_length_mm=0.5))
    assert r.status == Status.WARNING and r.statistics.quality_warnings == 101
    assert lengths(r) == pytest.approx([hypot(0.1, 0.2)] * 100)
    assert r.diagnostics[0].code == "NARROW_COLUMN"
    issue = r.diagnostics[1]
    assert issue.code == "SHORT_STITCH" and issue.stitch_index == 0
    assert issue.measured_mm == pytest.approx(hypot(0.1, 0.2)) and issue.constraint_mm == 0.5
    assert issue.along_mm == 0.2 and issue.rail == "RIGHT"


def test_l_crossing_rails() -> None:
    shape = column_from_rails(line(p(0), p(10, 3)), line(p(0, 3), p(10)))
    failure(generate(shape, params()), "RAIL_CROSSING")


def test_m_reverse() -> None:
    r = generate(
        straight(),
        params(),
        options=opts(reverse_direction=True, starting_rail="RIGHT"),
        entry=p(20, 4),
        exit_point=p(0, 4),
    )
    assert lengths(r) == pytest.approx([sqrt(16.04)] * 100)
    for i, q in enumerate(positions(r)):
        assert q.x == pytest.approx(20 - i / 5, abs=1e-12) and q.y == 4 * (1 - i % 2)


def test_n_corner() -> None:
    shape = column_from_rails(
        Polyline(points=(p(0), p(10), p(10, 10)), closed=False),
        Polyline(points=(p(0, 2), p(8, 2), p(8, 10)), closed=False),
    )
    r = generate(shape, params(), options=opts())
    assert len(positions(r)) == 91
    assert r.statistics.maximum_turn_deg == pytest.approx(90)
    assert r.correspondence.at(9).midpoint == p(9, 1)
    failure(
        generate(shape, params(), options=opts(rail_alignment_mode="REVERSE_RIGHT")),
        "UNSUPPORTED_CORNER",
    )


def test_o_excessive() -> None:
    for spacing in (1e-320, 1e-15):
        failure(generate(straight(), params(spacing)), "GENERATION_LIMIT_EXCEEDED")
    failure(
        generate(
            straight(8),
            params(maximum=3, split=3),
            options=opts(maximum_generated_stitches=299),
        ),
        "GENERATION_LIMIT_EXCEEDED",
    )
