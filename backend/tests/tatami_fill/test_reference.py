from itertools import pairwise
from math import cos, hypot, isfinite, pi, radians, sin

import pytest
from shapely.geometry import LineString, Polygon

from app.domain.geometry import PolygonGeometry
from app.engines.tatami_fill import (
    StaggerMode,
    Status,
    TatamiFillResult,
    generate,
    stagger_pattern,
)

from . import box, circle, holed, opts, params, points, ring


def verify(result: TatamiFillResult) -> None:
    assert result.status != Status.ERROR, result.diagnostics
    stats = result.statistics
    assert stats and stats.stitch_count == sum(len(f.commands) for f in result.fragments)
    assert stats.fragment_count == stats.interval_count == len(result.fragments)
    shapes = [
        Polygon(
            [(q.x, q.y) for q in r.exterior.points],
            [[(q.x, q.y) for q in h.points] for h in r.holes],
        )
        for r in result.effective_regions
    ]
    total = 0.0
    for f in result.fragments:
        values = points(f)
        line = LineString([(q.x, q.y) for q in values])
        assert shapes[f.region_id].covers(line)
        assert line.length == pytest.approx(
            hypot(values[0].x - values[-1].x, values[0].y - values[-1].y)
        )
        for a, b in pairwise(values):
            d = hypot(a.x - b.x, a.y - b.y)
            assert isfinite(d) and d > 0
            assert (
                not result.options.maximum_stitch_length_mm
                or d <= result.options.maximum_stitch_length_mm
            )
            total += d
    assert total == pytest.approx(stats.movement_length_mm)


def failure(r: TatamiFillResult, code: str) -> None:
    assert r.status == Status.ERROR and r.diagnostics[0].code == code
    assert r.rows == r.fragments == () and r.statistics is None


def test_a_rectangle() -> None:
    r = generate(box(), params(), options=opts(distribution_mode="BALANCED"))
    verify(r)
    s = r.statistics
    assert s.original_area_mm2 == s.effective_area_mm2 == s.movement_length_mm == 200
    assert s.row_count == s.fragment_count == 10 and s.stitch_count == 50
    assert s.minimum_length_mm == s.maximum_length_mm == s.average_length_mm == 4
    assert s.average_row_spacing_mm == s.maximum_row_gap_mm == 1
    assert s.stitches_per_mm == 0.25 and s.bounds.min_y == 0.5 and s.bounds.max_y == 9.5
    for i, f in enumerate(r.fragments):
        assert [(q.x, q.y) for q in points(f)] == [
            (20 - x if i % 2 else x, i + 0.5) for x in range(0, 21, 4)
        ]


def test_b_hole() -> None:
    r = generate(holed(), params(), options=opts())
    verify(r)
    s = r.statistics
    assert s.original_area_mm2 == s.movement_length_mm == 184
    assert (s.row_count, s.fragment_count, s.stitch_count) == (10, 14, 46)
    assert [len(row.fragments) for row in r.rows] == [1] * 3 + [2] * 4 + [1] * 3
    for row in r.rows[3:7]:
        for f in row.fragments:
            xs = [q.x for q in points(f)]
            assert max(xs) <= 8 or min(xs) >= 12
    assert [f.interval_id for f in r.rows[3].fragments] == [1, 0]


def test_c_vertical() -> None:
    r = generate(box(), params(90), options=opts())
    verify(r)
    assert len(r.rows) == 20 and r.statistics.stitch_count == 60
    assert r.statistics.movement_length_mm == pytest.approx(200)
    for i, f in enumerate(r.fragments):
        assert len(f.commands) == 3 and {q.x for q in points(f)} == {19.5 - i}
        assert {f.initial_position.y, f.final_position.y} == {0, 10}


def test_d_half_stagger() -> None:
    r = generate(
        box(),
        params(stagger=stagger_pattern(StaggerMode.HALF_STAGGER)),
        options=opts(
            distribution_mode="GLOBAL_STAGGER_GRID", short_stitch_control_enabled=False
        ),
    )
    verify(r)
    assert r.statistics.stitch_count == 55 and r.statistics.movement_length_mm == 200
    for i, f in enumerate(r.fragments):
        assert sorted(q.x for q in points(f)) == (
            [0, 2, 6, 10, 14, 18, 20] if i % 2 else [0, 4, 8, 12, 16, 20]
        )


@pytest.mark.parametrize("angle", [15, 30, 45, 60, 135, 180, 235.6, 270, 359.99])
def test_e_angle(angle: float) -> None:
    r = generate(box(), params(angle), options=opts())
    verify(r)
    c, s = cos(radians(angle)), sin(radians(angle))
    assert r.statistics.average_row_spacing_mm == pytest.approx(1)
    for row in r.rows:
        for f in row.fragments:
            for q in points(f):
                assert 0 <= q.x <= 20 and 0 <= q.y <= 10
                assert q.y * c - q.x * s == pytest.approx(row.row_id + 0.5, abs=1e-10)


def test_f_concave() -> None:
    area = PolygonGeometry(exterior=ring((0, 0), (10, 0), (10, 3), (4, 3), (4, 8), (0, 8)))
    r = generate(area, params(), options=opts())
    verify(r)
    assert r.statistics.movement_length_mm == 3 * 10 + 5 * 4
    assert [f.interval.end.x for f in r.fragments] == [10] * 3 + [4] * 5


def test_g_three_holes() -> None:
    holes = tuple(box(x, 2, 2, 6).exterior for x in (3, 9, 15))
    r = generate(box(holes=holes), params(), options=opts())
    verify(r)
    assert r.statistics.fragment_count == 4 + 6 * 4
    assert r.statistics.movement_length_mm == 200 - 3 * 2 * 6
    for row in r.rows[2:8]:
        assert sorted((f.interval.start.x, f.interval.end.x) for f in row.fragments) == [
            (0, 3),
            (5, 9),
            (11, 15),
            (17, 20),
        ]


def test_h_islands() -> None:
    r = generate([box(), box(30)], params(), options=opts())
    verify(r)
    assert r.statistics.represented_regions == 2 and r.statistics.movement_length_mm == 400
    for row in r.rows:
        assert {f.region_id for f in row.fragments} == {0, 1}
        for f in row.fragments:
            assert all(0 <= q.x - 30 * f.region_id <= 20 for q in points(f))


def test_i_curves() -> None:
    path = circle()
    settings = opts(minimum_preferred_stitch_length_mm=3.9, maximum_curve_deviation_mm=0.005)
    r = generate(path, params(), options=settings)
    verify(r)
    assert r == generate(path, params(), options=settings)
    assert r.statistics.effective_area_mm2 == pytest.approx(pi * 100, abs=0.3)
    assert r.statistics.maximum_row_gap_mm == 1 and r.statistics.short_stitch_count > 0
    for f in r.fragments:
        for q in (f.initial_position, f.final_position):
            assert hypot(q.x, q.y) == pytest.approx(10, abs=0.006)


def test_j_narrow() -> None:
    r = generate(box(h=0.2), params(), options=opts())
    assert r.status == Status.WARNING and r.rows == ()
    assert r.statistics.unrepresented_regions == 1 and r.statistics.movement_length_mm == 0
    assert r.statistics.bounds is r.statistics.maximum_length_mm is None
    assert {d.code for d in r.diagnostics} == {"UNREPRESENTED_REGION", "EMPTY_FILL_REGION"}


def test_k_compensation() -> None:
    region = box()
    before = region.model_dump_json()
    r = generate(region, params(comp=0.2), options=opts())
    verify(r)
    b = r.statistics.effective_bounds
    assert b.max_x - b.min_x == pytest.approx(20.4)
    assert b.max_y - b.min_y == pytest.approx(10.4)
    assert r.statistics.effective_area_mm2 == pytest.approx(212.16)
    assert r.fragments[0].initial_position.x == pytest.approx(-0.2)
    assert region.model_dump_json() == before


def test_l_invalid() -> None:
    bow = ring((0, 0), (4, 4), (0, 4), (4, 0))
    failure(generate(bow, params(), options=opts()), "INVALID_FILL_GEOMETRY")


@pytest.mark.parametrize(
    "limits",
    [
        dict(maximum_generated_rows=9),
        dict(maximum_generated_fragments=13),
        dict(maximum_generated_stitches=45),
    ],
)
def test_m_limits(limits: dict[str, int]) -> None:
    failure(generate(holed(), params(), options=opts(**limits)), "GENERATION_LIMIT_EXCEEDED")
    failure(
        generate(box(), params(spacing=1e-320), options=opts()), "GENERATION_LIMIT_EXCEEDED"
    )
    failure(generate(box(), params(length=1e-320), options=opts()), "GENERATION_LIMIT_EXCEEDED")
