from math import hypot, inf, nan

import pytest
from pydantic import ValidationError

from app.domain.design import EmbroideryDesign, EmbroideryObject
from app.domain.geometry import Polyline
from app.domain.parameters import Stagger
from app.domain.plan import StitchPlan
from app.domain.project import EmbroideryProject
from app.domain.serialization import deserialize_project, serialize_project
from app.engines.tatami_fill import (
    StaggerMode,
    Status,
    TatamiOptions,
    generate,
    stagger_pattern,
)
from app.geometry import Affine, LimitError
from app.geometry.scanlines import clip
from tests.domain.conftest import design, empty_project, fill, outline, satin

from . import box, holed, opts, params, points, pt, ring
from .test_reference import failure, verify

__all__ = ["design", "empty_project", "fill", "outline", "satin"]


@pytest.mark.parametrize(
    ("mode", "phases"),
    [
        ("NONE", [0]),
        ("HALF_STAGGER", [0, 2]),
        ("THIRD_STAGGER", [0, 4 / 3, 8 / 3]),
        ("QUARTER_STAGGER", [0, 1, 2, 3]),
        ("CUSTOM_REPEAT", [0, 1.5, 3, 0.5, 2]),
    ],
)
def test_shared_phase(mode: str, phases: list[float]) -> None:
    custom = Stagger(offset_fraction=0.375, cycle_rows=5) if mode == "CUSTOM_REPEAT" else None
    stagger = stagger_pattern(StaggerMode(mode), custom=custom)
    shape = [box(-10, -4, 9), box(3, -4, 11)]
    p = params(stagger=stagger)
    settings = opts(distribution_mode="GLOBAL_STAGGER_GRID")
    r = generate(shape, p, options=settings)
    verify(r)
    assert r == generate(shape, p, options=settings)
    for row in r.rows:
        phase = phases[row.row_id % len(phases)]
        assert row.stagger_mm == pytest.approx(phase)
        for f in row.fragments:
            actual = sorted(q.x for q in points(f))
            a, b = f.interval.start.x, f.interval.end.x
            assert actual == pytest.approx(
                [a, *[4 * i + phase for i in range(-5, 6) if a < 4 * i + phase < b], b]
            )


@pytest.mark.parametrize("angle", [0, 15, 30, 45, 60, 90, 135])
def test_rigid_transform(angle: float) -> None:
    transform = Affine.rotation(angle).then(Affine.translation(-11.5, 27))
    pattern = Stagger(offset_fraction=0.5, cycle_rows=2)
    reference = generate(holed(), params(stagger=pattern), options=TatamiOptions())
    result = generate(
        transform.apply(holed()),
        params(angle, stagger=pattern),
        options=TatamiOptions(origin=transform.apply(pt(0))),
    )
    verify(result)
    assert [row.row_id for row in result.rows] == list(range(10))
    for a, b in zip(reference.fragments, result.fragments, strict=True):
        for first, second in zip(points(a), points(b), strict=True):
            expected = transform.apply(first)
            assert hypot(expected.x - second.x, expected.y - second.y) < 1e-10


@pytest.mark.parametrize("mode", ["GLOBAL_STAGGER_GRID", "BALANCED", "FIXED_INTERVAL"])
def test_reversal_and_limits(mode: str) -> None:
    st = Stagger(offset_fraction=1 / 3, cycle_rows=3) if mode == "GLOBAL_STAGGER_GRID" else None
    p = params(31.5, stagger=st)
    r = generate(holed(), p, options=opts(distribution_mode=mode))
    rev = generate(holed(), p, options=opts(distribution_mode=mode, reverse_start=True))
    verify(r)
    verify(rev)
    for x, y in zip(r.rows, rev.rows, strict=True):
        for a, b in zip(x.fragments, reversed(y.fragments), strict=True):
            assert points(a) == points(b)[::-1] and a.interval_id == b.interval_id


def test_fixed_edges() -> None:
    region = box(w=8.1, h=1)
    base = dict(distribution_mode="FIXED_INTERVAL", minimum_preferred_stitch_length_mm=1)
    raw = generate(region, params(), options=opts(**base, short_stitch_control_enabled=False))
    assert [q.x for q in points(raw.fragments[0])] == [0, 4, 8, 8.1]
    d = raw.diagnostics[0]
    assert (d.code, d.row_id, d.region_id, d.interval_id, d.stitch_index) == (
        "SHORT_STITCH",
        0,
        0,
        0,
        2,
    )
    assert d.measured_mm == pytest.approx(0.1) and d.constraint_mm == 1
    moved = generate(region, params(), options=opts(**base))
    assert (
        moved.statistics.adjusted_stitch_count == 2 and not moved.statistics.short_stitch_count
    )
    assert [q.x for q in points(moved.fragments[0])] == [0, 4, 6.05, 8.1]
    merged = generate(
        region, params(), options=TatamiOptions(**base, maximum_stitch_length_mm=5)
    )
    assert [q.x for q in points(merged.fragments[0])] == [0, 4, 8.1]
    balanced = generate(
        region,
        params(),
        options=TatamiOptions(maximum_stitch_length_mm=5, minimum_preferred_stitch_length_mm=3),
    )
    assert [q.x for q in points(balanced.fragments[0])] == [0, 4.05, 8.1]


def test_inset_and_tiny_interval() -> None:
    r = generate(
        holed(), params(), options=opts(edge_inset_mm=0.5, alternate_row_direction=False)
    )
    verify(r)
    assert all(not row.reversed for row in r.rows)
    assert r.statistics.movement_length_mm == 170
    assert [(f.initial_position.x, f.final_position.x) for f in r.rows[3].fragments] == [
        (0.5, 7.5),
        (12.5, 19.5),
    ]
    failure(
        generate(box(w=0.2), params(), options=opts(edge_inset_mm=0.1)), "SHORT_FILL_INTERVAL"
    )
    small = generate(
        box(w=0.05, h=1), params(), options=opts(minimum_preferred_stitch_length_mm=0.1)
    )
    assert small.statistics.stitch_count == 1 and small.statistics.movement_length_mm == 0.05
    assert [d.code for d in small.diagnostics] == ["SHORT_FILL_INTERVAL", "SHORT_STITCH"]


def test_grid_and_boundaries() -> None:
    area = ring((0, 0), (10, 0), (0, 10))
    r = generate(area, params(), options=TatamiOptions(row_phase_mm=0))
    verify(r)
    assert len(r.rows) == 10 and r.rows[0].offset_mm == 0
    assert r.statistics.movement_length_mm == 55
    change = generate(box(), params(), options=TatamiOptions(row_phase_mm=-0.25))
    assert [row.offset_mm for row in change.rows] == [i + 0.75 for i in range(10)]
    with pytest.raises(LimitError):
        clip(holed(), 0, 1, phase_mm=0.5, max_intervals=13)
    assert (
        sum(len(x.segments) for x in clip(holed(), 0, 1, phase_mm=0.5, max_intervals=14)) == 14
    )


def test_missing_regions_and_coverage() -> None:
    shape = [box(h=1), box(y=3, h=0.1), box(y=4, h=1)]
    r = generate(
        shape,
        params(),
        options=opts(
            maximum_preferred_row_spacing_mm=0.8, minimum_preferred_stitch_length_mm=2
        ),
    )
    verify(r)
    assert r.statistics.represented_regions == 2 and r.statistics.unrepresented_regions == 1
    assert r.statistics.maximum_row_gap_mm == 4
    assert r.diagnostics[0].region_id == 1
    assert {i.code for i in r.diagnostics} == {
        "UNREPRESENTED_REGION",
        "EXCESSIVE_ROW_SPACING",
    }
    crowded = generate(box(h=2), params(), options=opts(minimum_preferred_stitch_length_mm=2))
    assert crowded.diagnostics[0].code == "EXCESSIVE_DENSITY"
    assert crowded.diagnostics[0].measured_mm == 1


def test_offset_topology() -> None:
    r = generate(holed(), params(comp=0.5), options=opts())
    verify(r)
    assert r.statistics.effective_area_mm2 == 21 * 11 - 9
    assert len(r.effective_regions[0].holes) == 1
    r = generate(holed(), params(comp=2.1), options=opts())
    assert not r.effective_regions[0].holes
    assert {i.code for i in r.diagnostics} == {
        "COMPENSATION_COLLAPSE",
        "COMPENSATION_TOPOLOGY_CHANGE",
        "COMPENSATION_AREA_CHANGE",
    }
    merged = generate([box(), box(21)], params(comp=1), options=opts())
    assert merged.statistics.represented_regions == 1 and merged.status == Status.WARNING
    gone = generate(box(), params(comp=-6), options=opts())
    assert gone.statistics.effective_area_mm2 == 0 and not gone.fragments
    assert gone.diagnostics[0].code == "COMPENSATION_COLLAPSE"
    neck = ring(
        (0, 0),
        (5, 0),
        (5, 2),
        (8, 2),
        (8, 0),
        (13, 0),
        (13, 5),
        (8, 5),
        (8, 3),
        (5, 3),
        (5, 5),
        (0, 5),
    )
    split = generate(neck, params(comp=-0.6), options=opts())
    verify(split)
    assert split.statistics.represented_regions == 2
    assert split.diagnostics[0].code == "COMPENSATION_TOPOLOGY_CHANGE"


def test_invalid_inputs() -> None:
    for area in (
        [],
        [1],
        Polyline(points=(pt(0), pt(1)), closed=False),
        [box(), box(20)],
        [box(), box(19)],
        box().model_copy(update={"holes": (123,)}),
    ):
        failure(generate(area, params(), options=opts()), "INVALID_FILL_GEOMETRY")
    failure(generate(box(holes=(box(40).exterior,)), params(), options=opts()), "INVALID_HOLE")
    failure(generate(box(), params(length=5), options=opts()), "INVALID_STITCH_LENGTH")
    failure(
        generate(box(), params(), options=opts(minimum_preferred_stitch_length_mm=5)),
        "INVALID_STITCH_LENGTH",
    )
    failure(
        generate(
            box(),
            params(stagger=Stagger(offset_fraction=0.5, cycle_rows=2)),
            options=opts(distribution_mode="BALANCED"),
        ),
        "INVALID_STAGGER_CONFIGURATION",
    )
    failure(generate(box(), params(), source_revision=-1), "INVALID_PARAMETERS")
    failure(generate(box()), "INVALID_PARAMETERS")
    failure(
        generate(box(), params().model_copy(update={"angle_deg": nan})), "INVALID_PARAMETERS"
    )
    with pytest.raises(ValueError):
        stagger_pattern(StaggerMode.CUSTOM_REPEAT)
    with pytest.raises(ValueError):
        stagger_pattern(StaggerMode.NONE, custom=Stagger(offset_fraction=0.5, cycle_rows=2))


@pytest.mark.parametrize(
    "config",
    [
        dict(maximum_generated_rows=0),
        dict(maximum_generated_stitches=1_000_001),
        dict(maximum_generated_fragments=True),
        dict(row_phase_mm=nan),
        dict(edge_inset_mm=-1),
        dict(distribution_mode="random"),
        dict(maximum_curve_deviation_mm=inf),
        dict(maximum_stitch_length_mm=0),
        dict(alternate_row_direction=1),
    ],
)
def test_option_validation(config: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        TatamiOptions(**config)


def test_object_and_plan(
    fill: EmbroideryObject,
    outline: EmbroideryObject,
    design: EmbroideryDesign,
    empty_project: EmbroideryProject,
) -> None:
    snapshot = fill.model_dump_json()
    r = generate(fill, source_revision=design.revision)
    verify(r)
    assert r.thread_id == "blue" and r.source_revision == 2 and r.source_object_id == "fill"
    assert r.options.distribution_mode == "GLOBAL_STAGGER_GRID"
    assert r.parameters.underlay == fill.parameters.underlay
    assert fill.model_dump_json() == snapshot
    f = r.fragments[0]
    draft = StitchPlan(
        schema_version=1,
        id="piece",
        source_design_id=design.id,
        source_revision=2,
        initial_thread_id="blue",
        initial_position=f.initial_position,
        commands=f.commands,
        finalized=False,
    )
    project = EmbroideryProject.model_validate(
        {**vars(empty_project), "design": design, "stitch_plan": draft}
    )
    text = serialize_project(project)
    assert "row_phase_mm" not in text and deserialize_project(text) == project
    assert (
        generate(deserialize_project(text).design.layers[0].objects[0], source_revision=2) == r
    )
    assert (
        generate(fill.model_copy(update={"entry": pt(0)})).diagnostics[0].code
        == "PLACEMENT_DEFERRED"
    )
    failure(generate(outline), "INVALID_PARAMETERS")
    failure(generate(fill, params()), "INVALID_PARAMETERS")


def test_rotated_thin_bounds() -> None:
    area = Affine.rotation(45).apply(box(w=200, h=5))
    r = generate(area, params(45), options=opts(maximum_generated_rows=5))
    verify(r)
    assert len(r.rows) == 5
    triangle = ring((0, 0), (10, 0), (0, 10))
    tangent = generate(
        triangle, params(), options=TatamiOptions(row_phase_mm=0, maximum_generated_rows=10)
    )
    assert len(tangent.rows) == 10


def test_roundoff_and_work_limits() -> None:
    r = generate(box(w=400, h=1), params(), options=opts(maximum_generated_stitches=100))
    assert r.statistics.stitch_count == 100 and r.statistics.adjusted_stitch_count == 0
    r = generate(
        box(w=1, h=1), params(length=0.1), options=TatamiOptions(maximum_stitch_length_mm=0.1)
    )
    verify(r)
    assert r.statistics.stitch_count == 11
    failure(
        generate(
            box(),
            params(),
            options=opts(distribution_mode="FIXED_INTERVAL", maximum_generated_stitches=6),
        ),
        "GENERATION_LIMIT_EXCEEDED",
    )
