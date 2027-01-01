from itertools import pairwise
from math import cos, pi, sin

import pytest
import shapely as sh

from app.domain.geometry import (
    CubicBezierSegment,
    Point2D,
    Polyline,
    SatinColumn,
    VectorPath,
)
from app.domain.parameters import SatinStitchParameters, Underlay, UnderlayLayer
from app.engines.satin_stitch import SatinOptions, SatinStitchResult, column_from_rails
from app.engines.satin_stitch import generate as build
from tests.satin_stitch import circle, curved, line, opts, p, params, straight

LIMIT = 10.0
CHORD = 0.05 + 1e-6


def layer(kind: str, **values: float) -> UnderlayLayer:
    base = {"stitch_length_mm": 2.5, "inset_mm": 0.5}
    if kind == "ZIGZAG":
        base["spacing_mm"] = 2.0
    return UnderlayLayer(kind=kind, **{**base, **values})


def with_layers(*layers: UnderlayLayer, **values: float) -> SatinStitchParameters:
    base = params(maximum=LIMIT, **values)
    return base.model_copy(update={"underlay": Underlay(layers=layers)})


CENTER, EDGE, ZIGZAG = layer("CENTER_RUN"), layer("EDGE_RUN"), layer("ZIGZAG")
STACKS = {"center": (CENTER,), "edge": (EDGE,), "zigzag": (ZIGZAG,), "both": (EDGE, ZIGZAG)}


def bend(inner: float = 3, outer: float = 7) -> SatinColumn:
    rails = [
        Polyline(
            points=tuple(p(r * cos(pi * i / 40), r * sin(pi * i / 40)) for i in range(41)),
            closed=False,
        )
        for r in (inner, outer)
    ]
    return column_from_rails(*rails)


def chevron() -> SatinColumn:
    rails = [
        Polyline(points=(p(-10, y), p(0, y + 8), p(10, y)), closed=False) for y in (0.0, 5.0)
    ]
    return column_from_rails(*rails)


SHAPES = {
    "straight": straight(4, 20),
    "tapered": column_from_rails(line(p(0), p(20, 1.5)), line(p(0, 6), p(20, 4))),
    "curved": curved(),
    "bend": bend(),
    "corner": chevron(),
    "ring": column_from_rails(circle(8), circle(12)),
}


def points(r: SatinStitchResult) -> list[Point2D]:
    assert r.underlay_start and r.underlay, r.diagnostics
    return [r.underlay_start, *(c.target for c in r.underlay)]


def xy(items: list[Point2D]) -> list[tuple[float, float]]:
    return [(q.x, q.y) for q in items]


def body(r: SatinStitchResult) -> list[Point2D]:
    """Everything before the closing move toward the rail corner."""
    items = points(r)
    end = sh.Point(items[-1].x, items[-1].y)
    while len(items) > 2 and sh.LineString(xy(items[-2:])).distance(end) == 0:
        items = items[:-1]
        if rails(r).distance(sh.Point(items[-1].x, items[-1].y)) >= 0.5 - 1e-6:
            return items
        end = sh.Point(items[-1].x, items[-1].y)
    return items


def rails(r: SatinStitchResult) -> sh.MultiLineString:
    s = r.correspondence.sections
    return sh.MultiLineString([xy([c.left for c in s]), xy([c.right for c in s])])


def ribbon(r: SatinStitchResult) -> sh.Polygon:
    left, right = (list(g.coords) for g in rails(r).geoms)
    if r.correspondence.closed:
        a, b = sorted((sh.Polygon(left), sh.Polygon(right)), key=lambda g: g.area)
        return b.difference(a)
    return sh.Polygon(left + right[::-1])


@pytest.mark.parametrize("stack", STACKS)
@pytest.mark.parametrize("shape", SHAPES)
def test_containment_arrival_limits_and_determinism(shape: str, stack: str) -> None:
    column, settings = SHAPES[shape], with_layers(*STACKS[stack])
    plain = build(column, with_layers(UnderlayLayer(kind="NONE")))
    r = build(column, settings)
    items = points(r)
    # The top stitches are unchanged and begin exactly where the underlay stops.
    assert r.commands == plain.commands and r.statistics == plain.statistics
    assert items[-1] == r.initial_position == plain.initial_position
    assert not [d for d in r.diagnostics if d.code == "UNDERLAY_SKIPPED"]
    assert sh.covers(ribbon(r).buffer(1e-6), sh.LineString(xy(items)))
    inner = body(r)
    assert rails(r).distance(sh.MultiPoint(xy(inner))) >= 0.5 - 1e-6
    assert rails(r).distance(sh.LineString(xy(inner))) >= 0.5 - CHORD
    lengths = [sh.Point(a.x, a.y).distance(sh.Point(b.x, b.y)) for a, b in pairwise(items)]
    assert 0.3 < min(lengths) and max(lengths) <= 2.5 + 1e-9
    assert build(column, settings) == r


def test_straight_center_run_is_exact() -> None:
    r = build(straight(4, 20), with_layers(CENTER))
    out = [(0.5 + 19 * i / 8, 2.0) for i in range(9)]
    expected = [*out, *out[-2::-1], (0, 0)]
    assert [pytest.approx(q) for q in expected] == xy(points(r))


def test_straight_edge_run_visits_the_far_rail_first() -> None:
    items = xy(points(build(straight(4, 20), with_layers(EDGE))))
    assert items[0] == pytest.approx((0.5, 3.5))
    assert items[8] == pytest.approx((19.5, 3.5))
    assert items[10] == pytest.approx((19.5, 0.5))
    assert items[-2:] == [pytest.approx((0.5, 0.5)), (0, 0)]


def test_zigzag_passes_alternate_opposite_sides() -> None:
    r = build(straight(4, 20), with_layers(layer("ZIGZAG", spacing_mm=1.9)))
    peaks = [q for q in xy(points(r))[:-1] if min(abs(q[1] - 0.5), abs(q[1] - 3.5)) < 1e-9]
    assert len(peaks) == 2 * 11
    first, second = peaks[:11], peaks[11:][::-1]
    for i, (a, b) in enumerate(zip(first, second, strict=True)):
        assert a == pytest.approx((0.5 + 1.9 * i, 3.5 if i % 2 == 0 else 0.5))
        assert b == pytest.approx((a[0], 4 - a[1]))


def test_layers_keep_their_order() -> None:
    column = straight(4, 20)
    edge, zigzag = (points(build(column, with_layers(x)))[:-1] for x in (EDGE, ZIGZAG))
    for layers, first, second in (
        ((EDGE, ZIGZAG), edge, zigzag),
        ((ZIGZAG, EDGE), zigzag, edge),
    ):
        items = points(build(column, with_layers(*layers)))
        assert items[: len(first)] == first
        assert items[-len(second) - 1 : -1] == second


@pytest.mark.parametrize("stack", ["edge", "zigzag"])
def test_narrow_column_skips_wide_layers_with_a_warning(stack: str) -> None:
    r = build(straight(1, 20), with_layers(*STACKS[stack]))
    assert r.status == "WARNING" and r.underlay == () and r.underlay_start is None
    (issue,) = r.diagnostics
    assert issue.code == "UNDERLAY_SKIPPED" and "narrows to 1 mm" in issue.message
    assert (issue.measured_mm, issue.constraint_mm) == pytest.approx((1, 1))
    assert r.commands == build(straight(1, 20), params(maximum=LIMIT)).commands


def test_narrow_column_center_run_and_smaller_inset_fit() -> None:
    r = build(straight(1, 20), with_layers(CENTER))
    assert {q[1] for q in xy(points(r))[:-1]} == {0.5}
    small = build(straight(1, 20), with_layers(layer("EDGE_RUN", inset_mm=0.2)))
    assert {round(q[1], 6) for q in xy(points(small))[:-1]} == {0.2, 0.8}
    wide = build(straight(1, 20), with_layers(layer("CENTER_RUN", inset_mm=0.6)))
    assert wide.underlay == () and wide.diagnostics[0].code == "UNDERLAY_SKIPPED"


def test_only_the_layer_that_does_not_fit_is_skipped() -> None:
    column = straight(1, 20)
    r = build(column, with_layers(EDGE, CENTER))
    assert r.underlay == build(column, with_layers(CENTER)).underlay
    assert [d.code for d in r.diagnostics] == ["UNDERLAY_SKIPPED"]
    short = build(straight(4, 1), with_layers(CENTER))
    assert short.underlay == () and "too short" in short.diagnostics[0].message


@pytest.mark.parametrize("comp", [-0.3, 0.3])
def test_only_the_arrival_follows_pull_compensation(comp: float) -> None:
    column = straight(4, 20)
    plain = points(build(column, with_layers(EDGE, ZIGZAG)))
    r = build(column, with_layers(EDGE, ZIGZAG, comp=comp))
    items = points(r)
    assert items[:-1] == plain[:-1]
    assert items[-1] == r.initial_position == p(0, -comp)


@pytest.mark.parametrize("closed", [False, True])
@pytest.mark.parametrize("backwards", [False, True])
@pytest.mark.parametrize("rail", ["LEFT", "RIGHT"])
def test_arrival_with_other_top_directions(rail: str, backwards: bool, closed: bool) -> None:
    options = SatinOptions(
        starting_rail=rail,
        reverse_direction=backwards,
        closed_column_seam=0.3 if closed else 0,
    )
    column = SHAPES["ring" if closed else "tapered"]
    r = build(column, with_layers(EDGE, CENTER, ZIGZAG), options=options)
    items = points(r)
    assert items[-1] == r.initial_position and r.status != "ERROR"
    assert not [d for d in r.diagnostics if d.code == "UNDERLAY_SKIPPED"]
    assert sh.covers(ribbon(r).buffer(1e-6), sh.LineString(xy(items)))
    # The last inset needle sits beside the start, not at the other end.
    assert sh.Point(*xy(items)[-2]).distance(sh.Point(*xy(items)[-1])) < 1


def test_direction_guides_steer_the_zigzag() -> None:
    column = straight(4, 20)
    slanted = column.model_copy(update={"guides": (line(p(8), p(12, 4)),)})
    plain, guided = (build(c, with_layers(ZIGZAG)) for c in (column, slanted))
    assert plain.underlay != guided.underlay
    top = [q for q in xy(points(guided)) if abs(q[1] - 3.5) < 1e-6]
    assert top and sh.covers(ribbon(guided), sh.LineString(xy(points(guided)[:-1])))


@pytest.mark.parametrize(
    ("kind", "change"),
    [
        ("CENTER_RUN", {"stitch_length_mm": 1.5}),
        ("CENTER_RUN", {"inset_mm": 0.8}),
        ("EDGE_RUN", {"stitch_length_mm": 1.5}),
        ("EDGE_RUN", {"inset_mm": 0.8}),
        ("ZIGZAG", {"stitch_length_mm": 1.5}),
        ("ZIGZAG", {"spacing_mm": 3.0}),
        ("ZIGZAG", {"inset_mm": 0.8}),
    ],
)
def test_every_value_changes_the_underlay(kind: str, change: dict[str, float]) -> None:
    before = build(straight(4, 20), with_layers(layer(kind)))
    after = build(straight(4, 20), with_layers(layer(kind, **change)))
    assert before.underlay != after.underlay and before.commands == after.commands


def test_object_piece_limit_applies_to_underlay() -> None:
    r = build(straight(4, 20), with_layers(EDGE, ZIGZAG, split=1.2))
    lengths = [sh.Point(a.x, a.y).distance(sh.Point(b.x, b.y)) for a, b in pairwise(points(r))]
    assert max(lengths) <= 1.2 + 1e-9


def test_missing_inset_uses_the_documented_default() -> None:
    saved = UnderlayLayer(kind="EDGE_RUN", stitch_length_mm=2.5)
    explicit = build(straight(4, 20), with_layers(EDGE))
    assert build(straight(4, 20), with_layers(saved)).underlay == explicit.underlay


def test_rejections_are_atomic() -> None:
    tatami = UnderlayLayer(kind="TATAMI", stitch_length_mm=2.5, spacing_mm=2.0)
    for settings, options, code, text in (
        (with_layers(EDGE, tatami), opts(), "UNSUPPORTED_UNDERLAY", "not available on Satin"),
        (
            with_layers(layer("ZIGZAG", spacing_mm=1e-6)),
            opts(),
            "GENERATION_LIMIT_EXCEEDED",
            "zigzag spacing",
        ),
        (
            with_layers(EDGE),
            opts(maximum_generated_stitches=110),
            "GENERATION_LIMIT_EXCEEDED",
            "Underlay",
        ),
    ):
        r = build(straight(4, 20), settings, options=options)
        assert r.status == "ERROR" and r.commands == r.underlay == ()
        assert r.diagnostics[0].code == code and text in r.diagnostics[0].message


def wave(a: float, b: float, da: float, db: float, length: float) -> SatinColumn:
    """A gentle S with rails that are not parallel, as drawn by hand."""
    rails = [
        VectorPath(
            segments=(
                CubicBezierSegment(
                    start=p(0, y),
                    control1=p(length / 3, y + first),
                    control2=p(2 * length / 3, y + second),
                    end=p(length, y),
                ),
            ),
            closed=False,
        )
        for y, first, second in ((4.0, a + da, b + db), (0.0, a, b))
    ]
    return column_from_rails(*rails)


@pytest.mark.parametrize(
    "shape",
    [(1.1, -1.4, -0.4, 0.1, 35), (1.6, -1.5, -0.5, 0.1, 27), (4.0, -3.9, -0.5, 0.1, 27)],
)
def test_uneven_curves_have_no_tiny_edge_stitches(shape: tuple[float, ...]) -> None:
    # These produced stitches near 0.001 mm, which DST cannot hold.
    result = build(wave(*shape), with_layers(EDGE), options=opts())
    assert result.underlay and not result.diagnostics
    points = [result.underlay_start, *(c.target for c in result.underlay)]
    for a, b in pairwise(points):
        assert 0.15 <= sh.Point(a.x, a.y).distance(sh.Point(b.x, b.y)) <= 2.5 + 1e-9
