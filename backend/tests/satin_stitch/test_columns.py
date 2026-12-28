from math import hypot, isfinite, pi

import pytest

from app.domain.geometry import Polyline, QuadraticBezierSegment, VectorPath
from app.engines.satin_stitch import column_from_rails, generate, prepare
from app.geometry import Affine, GeometryError, reverse_path

from . import circle, curved, lengths, line, opts, p, params, positions, straight
from .test_reference import failure


def test_projected_direction_guide() -> None:
    a = straight()
    shape = column_from_rails(
        a.left_rail,
        reverse_path(a.right_rail),
        (line(p(3, 0.005), p(5, 4.005)), line(p(7), p(10, 4))),
    )
    m = prepare(shape)
    assert m.right_reversed and len(m.guide_distances) == 2
    assert m.at(m.guide_distances[0]).left == p(3)
    assert m.at(m.guide_distances[0]).right == p(5, 4)
    assert m.at(m.guide_distances[1]).right == p(10, 4)
    failure(
        generate(shape, params(), options=opts(guide_projection_tolerance_mm=0.001)),
        "INVALID_DIRECTION_GUIDE",
    )
    with pytest.raises(GeometryError):
        m.at(-1)


def test_contradictory_guides() -> None:
    a = straight()
    for guides in [
        (line(p(0), p(3, 4)),),
        (line(p(20), p(3, 4)),),
        (line(p(3), p(5, 9)),),
        (line(p(3, 4), p(3)),),
    ]:
        failure(
            generate(column_from_rails(a.left_rail, a.right_rail, guides), params()),
            "INVALID_DIRECTION_GUIDE",
        )
    for guides in ((line(p(3), p(3, 4)),) * 2, (line(p(8), p(8, 4)), line(p(5), p(5, 4)))):
        failure(
            generate(column_from_rails(a.left_rail, a.right_rail, guides), params()),
            "CROSSING_DIRECTION_GUIDES",
        )


def test_ambiguous_guide() -> None:
    rail = Polyline(points=(p(0, 1), p(0), p(2), p(2, 1)), closed=False)
    shape = column_from_rails(rail, line(p(0, 4), p(2, 4)), (line(p(1, 1), p(1, 4)),))
    failure(
        generate(shape, params(), options=opts(guide_projection_tolerance_mm=2)),
        "INVALID_DIRECTION_GUIDE",
    )


def test_nested_guides_wrap() -> None:
    inner, outer = circle(20, 64), circle(25, 64)
    guides = tuple(line(inner.points[i], outer.points[i]) for i in (48, 0, 16, 32))
    shape = column_from_rails(inner, reverse_path(outer), guides)
    r = generate(shape, params(), options=opts(reverse_direction=True, closed_column_seam=0.25))
    points = positions(r)
    assert points[0] == points[-1]
    assert points[0].x == pytest.approx(0, abs=1e-10) and points[0].y == pytest.approx(20)
    assert points[1].x > 0 and len(r.commands) % 2 == 0
    m = r.correspondence
    assert m.right_reversed
    for s, g in zip(m.guide_distances, guides, strict=True):
        assert m.at(s).left.coincides(g.start) and m.at(s).right.coincides(g.end)
    bad = column_from_rails(inner, outer, (guides[0], guides[2], guides[1], guides[3]))
    failure(generate(bad, params()), "CROSSING_DIRECTION_GUIDES")


@pytest.mark.parametrize("order", [False, True])
def test_offset_seams_different_resolutions(order: bool) -> None:
    inner, outer = circle(20, 360), circle(25, 720, 0.14)
    shape = column_from_rails(outer, inner) if order else column_from_rails(inner, outer)
    r = generate(shape, params(), options=opts(starting_rail="RIGHT", closed_column_seam=0.6))
    assert positions(r)[0] == r.final_position
    assert abs(r.statistics.centerline_length_mm - 45 * pi) < 0.01
    assert r.statistics.maximum_width_mm < 5.01
    assert r.statistics.minimum_width_mm > 4.99


def test_invalid_topology_and_alignment() -> None:
    crossed = Polyline(points=(p(0), p(1, 1), p(0, 1), p(1)), closed=False)
    failure(
        generate(column_from_rails(crossed, line(p(0, 4), p(2, 4))), params()),
        "RAIL_SELF_INTERSECTION",
    )
    failure(
        generate(
            column_from_rails(circle(2), Affine.translation(10, 0).apply(circle(1))), params()
        ),
        "INVALID_SATIN_GEOMETRY",
    )
    failure(
        generate(column_from_rails(line(p(-1), p(1)), line(p(0, 2), p(0, 4))), params()),
        "AMBIGUOUS_RAIL_ALIGNMENT",
    )
    failure(
        generate(column_from_rails(line(p(0), p(8)), line(p(2), p(5))), params()),
        "RAIL_CROSSING",
    )
    failure(
        generate(straight(), params(), options=opts(closed_column_seam=0.1)), "INVALID_SEAM"
    )


@pytest.mark.parametrize("reverse", [True, False])
def test_taper(reverse: bool) -> None:
    shape = column_from_rails(line(p(0), p(20)), line(p(0), p(20, 4)))
    failure(generate(shape, params()), "COLLAPSED_CROSS_SECTION")
    options = opts(allow_tapered_ends=True, reverse_direction=reverse)
    r = generate(shape, params(), options=options)
    assert min(lengths(r)) > 0
    assert r.statistics.minimum_width_mm == 0
    assert (r.final_position if reverse else r.initial_position) == p(0)
    failure(generate(shape, params(comp=0.1), options=options), "INVALID_COMPENSATION")


def test_quadratic_mixed_variable_column() -> None:
    def rail(y: float, h: float) -> VectorPath:
        q = QuadraticBezierSegment(start=p(0, y), control=p(4, y + h), end=p(8, y))
        return VectorPath(segments=(q, line(q.end, p(12, y))), closed=False)

    shape = column_from_rails(rail(0, 2), rail(3, 3), (line(p(8), p(8, 3)),))
    r = generate(shape, params(), options=opts(adaptive_density_enabled=True))
    assert max(lengths(r)) < 4
    assert r.statistics.maximum_width_mm == pytest.approx(3.5, abs=0.01)
    assert r.statistics.minimum_width_mm == pytest.approx(3)
    assert (
        r.statistics.reference_advances.maximum_mm > r.statistics.reference_advances.minimum_mm
    )
    assert r.correspondence.at(r.correspondence.guide_distances[0]).left == p(8)


@pytest.mark.parametrize("angle", [0, 1, 17, 33, 90, 180, 270, 317.5])
def test_rigid_motion(angle: float) -> None:
    transform = Affine.rotation(angle).then(Affine.translation(-12.75, 3.125))
    shape = transform.apply(straight())
    result = generate(shape, params(), options=opts())
    assert lengths(result) == pytest.approx(
        lengths(generate(straight(), params(), options=opts()))
    )
    assert result.initial_position == transform.apply(p(0))
    for q in positions(result):
        assert isfinite(q.x) and isfinite(q.y)


def test_hole_shortcut_rejected() -> None:
    shape = column_from_rails(circle(20), circle(25))
    failure(generate(shape, params(100, maximum=50), options=opts()), "STITCH_OUTSIDE_COLUMN")


def test_curved_compensation_and_density() -> None:
    ring = column_from_rails(circle(20), circle(25))
    r = generate(ring, params(comp=0.2), options=opts(adaptive_density_enabled=True))
    points = positions(r)
    assert r.statistics.traversal_count == 786
    assert r.statistics.right_pitch.average_mm == pytest.approx(0.4, abs=0.001)
    assert r.statistics.left_pitch.average_mm >= 0.3
    for i, q in enumerate(points):
        assert hypot(q.x, q.y) == pytest.approx(25.2 if i % 2 else 19.8, abs=0.003)
    failure(generate(ring, params(comp=21), options=opts()), "INVALID_COMPENSATION")
    failure(generate(curved(), params(comp=-2.1), options=opts()), "INVALID_COMPENSATION")
