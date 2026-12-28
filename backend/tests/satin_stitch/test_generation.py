from math import hypot, inf, nan

import pytest
from pydantic import ValidationError

from app.domain.design import EmbroideryDesign, EmbroideryObject
from app.domain.geometry import PolygonGeometry, Polyline
from app.domain.parameters import RunningStitchParameters
from app.domain.plan import End, StitchPlan
from app.domain.project import EmbroideryProject
from app.domain.serialization import deserialize_project, serialize_project
from app.engines.satin_stitch import SatinOptions, column_from_rails, generate
from tests.domain.conftest import design, empty_project, fill, outline, satin

from . import circle, lengths, line, opts, p, params, positions, straight
from .test_reference import failure

__all__ = ["design", "empty_project", "fill", "outline", "satin"]


def test_pass_spacing_schema_default() -> None:
    original = generate(straight(), params())
    assert len(positions(original)) == 51
    assert original.statistics.reference_pitch_mm == pytest.approx(0.8)
    assert (
        generate(straight(), params(0.2)).commands
        == generate(straight(), params(), options=opts()).commands
    )
    assert generate(straight(length=0.1), params()).statistics.left_pitch is None


@pytest.mark.parametrize(
    "values",
    [
        {"minimum_preferred_stitch_length_mm": -1},
        {"minimum_preferred_stitch_length_mm": nan},
        {"maximum_curve_deviation_mm": inf},
        {"maximum_curve_deviation_mm": 0},
        {"guide_projection_tolerance_mm": -1},
        {"starting_rail": "MIDDLE"},
        {"closed_column_seam": 1},
        {"closed_column_seam": -0.1},
        {"adaptive_density_enabled": 1},
        {"minimum_pitch_ratio": 1.1},
        {"maximum_pitch_ratio": 0.9},
        {"minimum_pitch_ratio": 0},
        {"short_stitch_threshold_mm": 1},
        {"retraction_fraction": 0},
        {"retraction_fraction": 0.5},
        {"maximum_generated_stitches": 0},
        {"maximum_generated_stitches": 1000001},
        {"maximum_generated_stitches": True},
        {"spacing_convention": "PIXEL"},
        {"split_strategy": "RANDOM"},
        {"rail_alignment_mode": "INDEX"},
    ],
)
def test_options(values: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        SatinOptions(**values)


def test_parameter_revalidation() -> None:
    source = straight()
    for result in (
        generate(source),
        generate(source, params(), source_revision=-1),
        generate(source, params(), options=opts(split_strategy="STAGGERED")),
        generate(source, params(), options=opts(minimum_preferred_stitch_length_mm=11)),
        generate(source, params().model_copy(update={"spacing_mm": 0})),
        generate(source, params().model_copy(update={"pull_compensation_mm": nan})),
        generate(source, params().model_copy(update={"maximum_stitch_length_mm": -1})),
        generate(source, RunningStitchParameters(stitch_length_mm=1)),
    ):
        failure(result, "INVALID_PARAMETERS")
    failure(generate(PolygonGeometry(exterior=circle(1)), params()), "INVALID_SATIN_GEOMETRY")
    broken = source.model_copy(update={"right_rail": circle(1)})
    failure(generate(broken, params()), "INVALID_SATIN_GEOMETRY")
    failure(
        generate(source, params(), options=opts(maximum_curve_deviation_mm=1e-20)),
        "NUMERICAL_PRECISION_LIMIT",
    )


def test_integration(
    design: EmbroideryDesign, empty_project: EmbroideryProject, satin: EmbroideryObject
) -> None:
    before = satin.model_dump_json()
    result = generate(satin, source_revision=design.revision)
    positions(result)
    assert result.source_object_id == "column" and result.thread_id == "gold"
    assert result.parameters.underlay == satin.parameters.underlay
    assert satin.model_dump_json() == before and result.source_revision == 2
    draft = StitchPlan(
        schema_version=1,
        id="fragment",
        source_design_id=design.id,
        source_revision=2,
        initial_position=result.initial_position,
        initial_thread_id=result.thread_id,
        commands=result.commands,
        finalized=False,
    )
    assert draft.statistics.stitches == draft.statistics.total_commands == len(result.commands)
    with pytest.raises(ValidationError):
        StitchPlan.model_validate({**vars(draft), "finalized": True})
    plan = StitchPlan.model_validate(
        {**vars(draft), "finalized": True, "commands": (*result.commands, End())}
    )
    project = EmbroideryProject.model_validate(
        {**vars(empty_project), "design": design, "stitch_plan": plan}
    )
    text = serialize_project(project)
    assert "spacing_convention" not in text and deserialize_project(text) == project
    assert generate(satin, source_revision=2) == result
    failure(generate(satin, params()), "INVALID_PARAMETERS")
    limited = generate(satin, options=opts(maximum_generated_stitches=1))
    assert limited.diagnostics[0].source_object_id == "column" and not limited.commands


def test_controls_and_guide_protection() -> None:
    inner, outer = circle(20), circle(25)
    ring = column_from_rails(inner, outer)
    options = opts(short_stitch_control_enabled=True, short_stitch_threshold_mm=0.38)
    r = generate(ring, params(), options=options)
    points = positions(r)
    assert len(points) == 709 and r.statistics.shortened_penetrations == 176
    assert r.statistics.left_edge_pitch.count == 178
    assert r.statistics.left_edge_pitch.average_mm > r.statistics.left_pitch.average_mm
    assert r.statistics.right_edge_pitch == r.statistics.right_pitch
    assert r.statistics.maximum_turn_deg > 0
    assert 21.24 < hypot(points[2].x, points[2].y) < 21.26
    assert 19.99 < hypot(points[4].x, points[4].y) <= 20.001
    assert all(19.99 < hypot(q.x, q.y) <= 25.001 for q in points)
    assert r == generate(ring, params(), options=options)
    guide = line(inner.points[128], outer.points[128])
    guided = generate(column_from_rails(inner, outer, (guide,)), params(), options=options)
    assert positions(guided)[354].coincides(guide.start)
    assert guided.statistics.shortened_penetrations == 175
    straight_r = generate(
        straight(),
        params(),
        options=opts(short_stitch_control_enabled=True, short_stitch_threshold_mm=0.5),
    )
    assert straight_r.statistics.shortened_penetrations == 0


def test_staggered_splits() -> None:
    shape = straight(8)
    settings = params(split=3)
    r = generate(shape, settings, options=opts(split_strategy="STAGGERED"))
    uniform = generate(shape, settings, options=opts())
    points = positions(r)
    assert max(lengths(r)) <= 3 and min(lengths(r)) > 2
    assert points[1].y != pytest.approx(points[5].y)
    assert r.commands[2::3] == uniform.commands[2::3]
    assert r.commands != uniform.commands and len(r.commands) == 300
    assert r == generate(shape, settings, options=opts(split_strategy="STAGGERED"))


def test_split_after_compensation() -> None:
    # Each diagonal is longer than the transverse width.
    failure(generate(straight(), params(maximum=4), options=opts()), "SPLIT_SATIN_REQUIRED")
    failure(
        generate(straight(), params(maximum=4.2, comp=0.2), options=opts()),
        "SPLIT_SATIN_REQUIRED",
    )
    result = generate(straight(), params(maximum=4.2, comp=0.2, split=4.2), options=opts())
    assert max(lengths(result)) <= 4.2 and len(result.commands) == 200
    assert result.commands[1].target == p(0.2, 4.2)
    narrow = generate(straight(), params(comp=-0.2), options=opts())
    assert narrow.initial_position == p(0, 0.2)
    assert narrow.statistics.bounds.max_y == 3.8
    failure(generate(straight(), params(comp=-2)), "INVALID_COMPENSATION")
    failure(generate(straight(), params(split=1e-310)), "GENERATION_LIMIT_EXCEEDED")


def test_entry_exit_and_object() -> None:
    adjusted = generate(straight(), params(), options=opts(), entry=p(0), exit_point=p(20, 4))
    assert len(adjusted.commands) == 101 and adjusted.final_position == p(20, 4)
    adjusted_object = EmbroideryObject(
        id="obj",
        name="Trim",
        thread_id="gold",
        source_geometry=straight(),
        parameters=params(),
        entry=p(0),
        exit=p(20, 4),
    )
    assert generate(adjusted_object, options=opts()).commands == adjusted.commands
    failure(
        generate(straight(), params(), options=opts(), entry=p(0, 4)), "ENTRY_EXIT_CONFLICT"
    )
    failure(
        generate(straight(), params(), options=opts(), exit_point=p(20, 1)),
        "ENTRY_EXIT_CONFLICT",
    )
    failure(
        generate(
            straight(), params(), options=opts(minimum_pitch_ratio=1), exit_point=p(20, 4)
        ),
        "ENTRY_EXIT_CONFLICT",
    )
    failure(
        generate(
            straight(),
            params(),
            options=opts(maximum_generated_stitches=100),
            exit_point=p(20, 4),
        ),
        "GENERATION_LIMIT_EXCEEDED",
    )
    failure(
        generate(column_from_rails(circle(20), circle(25)), params(), exit_point=p(25)),
        "ENTRY_EXIT_CONFLICT",
    )


def test_variable_inner_spacing() -> None:
    shape = column_from_rails(
        Polyline(points=(p(0), p(20)), closed=False),
        Polyline(points=(p(0, 2), p(10, 7), p(20, 2)), closed=False),
    )
    result = generate(shape, params(), options=opts(adaptive_density_enabled=True))
    assert max(lengths(result)) < 7.1
    assert result.statistics.minimum_width_mm == 2 and result.statistics.maximum_width_mm == 7
    assert result.correspondence.right_turn_deg > 50
    assert result.correspondence.left_turn_deg == 0
