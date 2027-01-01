"""Edge run and sparse fill underlay without the sequencer."""

from itertools import pairwise
from math import cos, hypot, pi, sin

import pytest
import shapely as sh
from shapely.errors import GEOSException

from app.domain.geometry import PolygonGeometry
from app.domain.parameters import TatamiFillParameters, Underlay, UnderlayLayer
from app.engines.tatami_fill import TatamiFillResult, UnderlayFragment, underlay
from app.engines.tatami_fill import generate as build
from app.geometry import _geos as geo
from tests.tatami_fill import box, circle, holed, opts, params, ring

CHORD = 0.05 + 1e-6


def layer(kind: str, **values: float) -> UnderlayLayer:
    base = {"stitch_length_mm": 3.0, "inset_mm": 0.5}
    if kind in ("TATAMI", "ZIGZAG"):
        base["spacing_mm"] = 3.0
    return UnderlayLayer(kind=kind, **{**base, **values})


EDGE, FILL = layer("EDGE_RUN"), layer("TATAMI")
STACKS = {"edge": (EDGE,), "fill": (FILL,), "both": (EDGE, FILL), "reversed": (FILL, EDGE)}


def with_layers(*layers: UnderlayLayer, **values: float) -> TatamiFillParameters:
    return params(**values).model_copy(update={"underlay": Underlay(layers=layers)})


def generate(source: object, *layers: UnderlayLayer, **values: float) -> TatamiFillResult:
    return build(source, with_layers(*layers, **values), options=opts())


def xy(run: UnderlayFragment) -> list[tuple[float, float]]:
    points = [run.initial_position, *(c.target for c in run.commands)]
    return [(q.x, q.y) for q in points]


def shapes(r: TatamiFillResult) -> list[sh.Polygon]:
    return [geo.polygon(region, 0.01) for region in r.underlay_regions]


def codes(r: TatamiFillResult) -> list[str]:
    return [d.code for d in r.diagnostics]


def comb() -> PolygonGeometry:
    """Concave on one side, so rows split and straight connectors are blocked."""
    return PolygonGeometry(
        exterior=ring(
            (0, 0), (24, 0), (24, 16), (18, 16), (18, 5), (14, 5), (14, 16), (0, 16), (0, 9)
        ),
        holes=(ring((4, 6), (9, 6), (7, 12)),),
    )


TWO = (holed(), box(30, 0, 8, 10))
CASES = {
    "solid": (box(), 0),
    "hole": (holed(), 0),
    "two regions": (TWO, 0),
    "45 degrees": (holed(), 45),
    "concave": (comb(), 20),
    "round": (circle(), 0),
}


@pytest.mark.parametrize("stack", STACKS)
@pytest.mark.parametrize("case", CASES)
def test_containment_order_limits_and_determinism(case: str, stack: str) -> None:
    source, angle = CASES[case]
    layers = STACKS[stack]
    plain = generate(source, UnderlayLayer(kind="NONE"), angle=angle)
    r = generate(source, *layers, angle=angle)
    # The top rows never change.
    assert r.rows == plain.rows and r.statistics == plain.statistics
    assert plain.underlay == () and not codes(r)
    areas = shapes(r)
    assert {run.region_id for run in r.underlay} == set(range(len(areas)))
    # Every region in turn, and within it the order of the object's layers.
    kinds = [layer.kind for layer in layers]
    order = [(run.region_id, kinds.index(run.kind)) for run in r.underlay]
    assert order == sorted(order)
    for run in r.underlay:
        area, points = areas[run.region_id], xy(run)
        path = sh.LineString(points)
        # Covers also proves that nothing is sewn inside a hole or in another region.
        assert area.covers(path)
        assert area.boundary.distance(sh.MultiPoint(points)) >= 0.5 - 1e-6
        assert area.boundary.distance(path) >= 0.5 - CHORD
        lengths = [sh.Point(a).distance(sh.Point(b)) for a, b in pairwise(points)]
        assert 0.15 <= min(lengths) and max(lengths) <= 3 + 1e-8
    assert generate(source, *layers, angle=angle) == r


def test_edge_run_follows_the_outer_boundary_and_every_hole() -> None:
    holes = tuple(box(x, 3, 4, 4).exterior for x in (3, 13, 23))
    r = generate(box(w=30, holes=holes), EDGE)
    assert len(r.underlay) == 4
    bounds = [sh.LinearRing(xy(run)).bounds for run in r.underlay]
    assert bounds[0] == pytest.approx((0.5, 0.5, 29.5, 9.5))
    # From the seam at the lower left, the holes follow nearest first.
    for got, x in zip(bounds[1:], (3, 13, 23), strict=True):
        assert got == pytest.approx((x - 0.5, 2.5, x + 4.5, 7.5))
    for run in r.underlay:
        assert xy(run)[0] == pytest.approx(xy(run)[-1])


def test_solid_fill_is_one_run_of_centered_rows() -> None:
    (run,) = generate(box(), FILL).underlay
    # 19 mm of usable width holds seven rows 3 mm apart with 0.5 mm left on each side.
    assert sorted({round(x, 6) for x, _ in xy(run)}) == [1, 4, 7, 10, 13, 16, 19]
    # Moving the artwork moves its rows with it, unlike the shared grid of the top rows.
    (moved,) = generate(box(100.25, -4), FILL).underlay
    assert [(x - 100.25, y + 4) for x, y in xy(moved)] == [pytest.approx(q) for q in xy(run)]


@pytest.mark.parametrize("angle", [0, 45, 300])
def test_fill_rows_cross_the_top_rows_at_a_right_angle(angle: float) -> None:
    r = generate(box(w=30, h=30), FILL, angle=angle)
    along = cos(angle * pi / 180), sin(angle * pi / 180)
    across = 0.0
    total = 0.0
    for run in r.underlay:
        for (x, y), (u, v) in pairwise(xy(run)):
            length = sh.Point(x, y).distance(sh.Point(u, v))
            total += length
            if abs((u - x) * along[0] + (v - y) * along[1]) < 1e-6:
                across += length
    assert across > 0.75 * total


def test_holes_split_rows_without_sewing_across() -> None:
    r = generate(holed(), FILL)
    assert len(r.underlay) == 2
    hole = sh.box(8, 3, 12, 7).buffer(0.5 - CHORD)
    assert all(not hole.intersects(sh.LineString(xy(run))) for run in r.underlay)


@pytest.mark.parametrize("compensation", [0.4, -0.3])
def test_inset_starts_at_the_boundary_before_compensation(compensation: float) -> None:
    plain = generate(holed(), EDGE, FILL)
    r = generate(holed(), EDGE, FILL, comp=compensation)
    assert r.underlay == plain.underlay and r.effective_regions != plain.effective_regions


def test_each_value_changes_the_layer() -> None:
    area = holed()
    for base, key, value in (
        (EDGE, "stitch_length_mm", 2.0),
        (EDGE, "inset_mm", 0.8),
        (FILL, "stitch_length_mm", 2.0),
        (FILL, "spacing_mm", 2.0),
        (FILL, "inset_mm", 0.8),
    ):
        changed = base.model_copy(update={key: value})
        assert generate(area, changed).underlay != generate(area, base).underlay
    # An absent inset is the frozen engine default.
    assert generate(area, EDGE.model_copy(update={"inset_mm": None})).underlay == (
        generate(area, EDGE).underlay
    )


def test_small_areas_skip_only_what_does_not_fit() -> None:
    r = generate(box(w=0.9, h=3), EDGE, FILL)
    assert codes(r) == ["UNDERLAY_SKIPPED"] * 2 and r.status == "WARNING"
    assert r.underlay == () and r.rows
    assert "Edge run underlay left out. The area is too small for a 0.5 mm inset" in (
        r.diagnostics[0].message
    )
    # A narrower inset still fits, and the larger region keeps both layers.
    mixed = generate((box(w=0.9, h=3), box(5, 0)), EDGE, FILL, layer("EDGE_RUN", inset_mm=0.2))
    assert [(d.code, d.region_id) for d in mixed.diagnostics] == [("UNDERLAY_SKIPPED", 0)] * 2
    assert {run.region_id for run in mixed.underlay} == {0, 1}
    # A wide part, a neck and a part that is too narrow.
    arm = PolygonGeometry(
        exterior=ring(
            (0, 0), (10, 0), (10, 4), (18, 4), (18, 4.8), (10, 4.8), (10, 10), (0, 10)
        )
    )
    r = generate(arm, EDGE)
    assert len(r.underlay) == 1 and codes(r) == ["UNDERLAY_PARTIAL"]


def arm(x: float, width: float, length: float = 20) -> PolygonGeometry:
    """A 20 × 10 mm body with an arm along the underlay rows, which fall at x = 1, 4, 7…"""
    return PolygonGeometry(
        exterior=ring(
            *((0, 0), (20, 0), (20, 10), (x + width, 10), (x + width, 10 + length)),
            *((x, 10 + length), (x, 10), (0, 10)),
        )
    )


def test_an_arm_between_two_rows_is_reported() -> None:
    for width, x in ((2, 1.6), (3, 1.3)):
        r = generate(arm(x, width), FILL)
        assert all(y < 10 for run in r.underlay for _, y in xy(run))
        assert codes(r) == ["UNDERLAY_PARTIAL"] and r.status == "WARNING"
        (issue,) = r.diagnostics
        assert "leaves a part of this area without rows" in issue.message
        assert (issue.region_id, issue.constraint_mm) == (0, 3)
    # Both remedies in the message work, and Edge run counts in either order.
    assert not codes(generate(arm(1.6, 2), EDGE, FILL))
    assert not codes(generate(arm(1.6, 2), FILL, EDGE))
    assert not codes(generate(arm(1.6, 2), layer("TATAMI", spacing_mm=1)))
    # A row reaches the wider arm, and the short one ends within one row spacing.
    assert not codes(generate(arm(1.1, 3.9), FILL))
    assert not codes(generate(arm(1.3, 3, length=3), FILL))


def test_an_edge_run_that_misses_the_arm_does_not_hide_it() -> None:
    r = generate(arm(1.6, 2), layer("EDGE_RUN", inset_mm=1.2), FILL)
    messages = [d.message for d in r.diagnostics]
    assert len(messages) == 2 and "Edge run underlay leaves out parts" in messages[0]
    assert "Fill underlay leaves a part of this area without rows" in messages[1]


def test_rows_across_a_gap_do_not_support_an_arm() -> None:
    # Two arms 0.2 mm apart. Rows at x = 4 and 7 reach only the wide one.
    pair = ring(
        *((0, 0), (20, 0), (20, 10), (9, 10), (9, 30), (3.3, 30)),
        *((3.3, 10), (3.1, 10), (3.1, 30), (1.3, 30), (1.3, 10), (0, 10)),
    )
    r = generate(PolygonGeometry(exterior=pair), FILL)
    assert {round(x, 6) for run in r.underlay for x, y in xy(run) if y > 13} == {4, 7}
    assert codes(r) == ["UNDERLAY_PARTIAL"]


def test_touching_paths_are_measured_separately() -> None:
    # Buffering these two paths in one call returns an invalid shape in GEOS 3.13.
    six = ring((13.5, 0), (5, 11.2), (-6.3, 11.4), (-10.5, 0), (-6.7, -9.3), (5.1, -10.1))
    assert not codes(generate(PolygonGeometry(exterior=six), EDGE, FILL))


def test_a_region_without_rows_gets_no_underlay() -> None:
    # The second region lies between two scanlines. Contraction removes it in the other case.
    flat = (box(), box(30, 0.6, 10, 0.3))
    r = generate(flat, layer("EDGE_RUN", inset_mm=0.05))
    assert "UNREPRESENTED_REGION" in codes(r)
    assert {run.region_id for run in r.underlay} == {0}
    r = generate((box(30, 0, 1.2, 10), box()), layer("EDGE_RUN", inset_mm=0.2), comp=-0.7)
    assert "COMPENSATION_COLLAPSE" in codes(r)
    assert {run.region_id for run in r.underlay} == {1}


@pytest.mark.parametrize("kind", ["CENTER_RUN", "ZIGZAG"])
def test_satin_layers_are_rejected(kind: str) -> None:
    r = generate(box(), layer(kind))
    assert r.status == "ERROR" and r.rows == r.underlay == ()
    assert r.diagnostics[0].code == "UNSUPPORTED_UNDERLAY"
    name = {"CENTER_RUN": "Center run", "ZIGZAG": "Zigzag"}[kind]
    assert r.diagnostics[0].message.startswith(f"{name} underlay is not available on Tatami")


def test_limits_fail_without_a_partial_result() -> None:
    r = generate(box(), layer("TATAMI", stitch_length_mm=4.5))
    assert r.diagnostics[0].code == "INVALID_STITCH_LENGTH"
    for bad in (
        layer("TATAMI", spacing_mm=1e-7),
        layer("EDGE_RUN", stitch_length_mm=1e-9),
    ):
        r = generate(box(), bad)
        assert r.status == "ERROR" and not r.rows and not r.underlay
        assert r.diagnostics[0].code == "GENERATION_LIMIT_EXCEEDED"
    # Underlay shares the budget of its rows.
    exact = 50 + sum(len(run.commands) for run in generate(box(), EDGE, FILL).underlay)
    for budget, status in ((exact, "SUCCESS"), (exact - 1, "ERROR")):
        r = build(
            box(), with_layers(EDGE, FILL), options=opts(maximum_generated_stitches=budget)
        )
        assert r.status == status
    r = generate(box(), layer("EDGE_RUN", stitch_length_mm=0.1))
    assert codes(r) == ["UNDERLAY_SKIPPED"] and "too short to sew" in r.diagnostics[0].message
    for length in (0.1, 1e-9):
        r = generate(box(), layer("TATAMI", stitch_length_mm=length))
        assert codes(r) == ["UNDERLAY_SKIPPED"] and r.rows


def test_a_connector_too_short_to_sew_does_not_drop_the_layer() -> None:
    # The nearest connector of 0.26 mm would split into two 0.13 mm stitches.
    item = layer("TATAMI", stitch_length_mm=0.25, spacing_mm=0.26)
    r = generate(box(w=3, h=3), item)
    assert codes(r) == [] and r.underlay
    for run in r.underlay:
        assert all(0.15 <= hypot(c - a, d - b) <= 0.251 for (a, b), (c, d) in pairwise(xy(run)))


def test_only_sewn_stitches_use_the_budget() -> None:
    # One row at x = 3. The hole leaves 0.1 mm above it and one full stitch below.
    source = box(w=6, h=4.1, holes=(box(2.4, 2.5, 1.2, 0.5).exterior,))
    item = layer("TATAMI", stitch_length_mm=1.5, spacing_mm=5)
    free = generate(source, item)
    sewn = sum(len(run.commands) for run in free.underlay)
    assert sewn == 1
    budget = free.statistics.stitch_count + sewn
    r = build(source, with_layers(item), options=opts(maximum_generated_stitches=budget))
    assert r.underlay == free.underlay


def test_a_geometry_failure_drops_only_the_underlay(monkeypatch: pytest.MonkeyPatch) -> None:
    def fail(*_: object, **__: object) -> None:
        raise GEOSException("TopologyException")

    plain = generate(box(), layer("NONE", stitch_length_mm=None, inset_mm=None))
    complete = generate(box(), EDGE)
    bare = generate(arm(1.6, 2), FILL)
    with monkeypatch.context() as patch:
        patch.setattr(underlay, "_shrink", fail)
        r = generate(box(), EDGE, FILL)
    assert codes(r) == ["UNDERLAY_SKIPPED"] * 2
    assert r.rows == plain.rows and not r.underlay
    # The coverage hint alone is not worth a layer.
    monkeypatch.setattr(underlay.geo.sh, "difference", fail)
    assert generate(box(), EDGE).underlay == complete.underlay
    r = generate(arm(1.6, 2), FILL)
    assert r.underlay == bare.underlay and not codes(r)


# Random shapes that once failed, reduced to a few points: shape, inset and layer.
STRAY = ring(
    *((3.97, -6.82), (3.58, -6.3), (2.88, -5.92), (2.12, -6.46)),
    *((1.96, -7.29), (2.38, -7.67), (3.06, -8.04), (3.8, -7.48)),
)
SLIVER = ring((5.011, -3.084), (2.162, -7.963), (3.149, -9.602), (7.097, -9.899))
SLIVER_HOLES = (
    ring(
        *(
            (5.926 + 0.475 * cos(pi * i / 9), -8.488 + 0.475 * sin(pi * i / 9))
            for i in range(18)
        )
    ),
    ring((5.26, -8.181), (4.696, -7.405), (3.783, -7.701), (3.783, -8.661), (4.696, -8.957)),
)

CROSSED = ring((11.78, -0.88), (2.07, 2.63), (-6.27, -10.62), (6.46, -17.44))
TURNS = tuple(2 * pi * i / 21 for i in range(21))
CROSSED_HOLE = ring(*((7.37 + 1.34 * cos(t), -7.8 + 1.34 * sin(t)) for t in TURNS))


@pytest.mark.parametrize(
    ("source", "item"),
    [
        # The miters that grow the inset back cross each other.
        (PolygonGeometry(exterior=CROSSED, holes=(CROSSED_HOLE,)), layer("TATAMI")),
        # GEOS leaves a fragment 0.78 mm from the edge.
        (PolygonGeometry(exterior=STRAY), layer("TATAMI", spacing_mm=1.5, inset_mm=1)),
        # Merging the close points of a tiny ring leaves two.
        (PolygonGeometry(exterior=SLIVER, holes=SLIVER_HOLES), layer("EDGE_RUN")),
    ],
)
def test_degenerate_insets_skip_or_stay_inside(
    source: PolygonGeometry, item: UnderlayLayer
) -> None:
    r = generate(source, item)
    assert r.status != "ERROR", r.diagnostics
    assert not any("geometry is too fine" in d.message for d in r.diagnostics)
    boundary = geo.polygon(source, 0.01).boundary
    for run in r.underlay:
        assert boundary.distance(sh.LineString(xy(run))) >= item.inset_mm - CHORD
