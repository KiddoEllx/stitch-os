import math
from datetime import UTC, datetime

import pytest
from pydantic import ValidationError

from app.domain.design import EmbroideryDesign, EmbroideryLayer, EmbroideryObject
from app.domain.geometry import (
    CubicBezierSegment,
    PolygonGeometry,
    Polyline,
    QuadraticBezierSegment,
)
from app.domain.parameters import TripleRunningParameters, ZigzagParameters
from app.domain.plan import End, StitchPlan
from app.domain.project import EmbroideryProject
from app.domain.serialization import deserialize_project, serialize_project
from app.domain.threads import EmbroideryThread, ThreadColor, ThreadPalette
from app.engines.running_stitch import RunningOptions, Status, generate
from app.geometry import Affine

from . import lengths, line, p, positions, rectangle, single


@pytest.mark.parametrize(
    "settings",
    [
        {"minimum_stitch_length_mm": -0.1},
        {"maximum_stitch_length_mm": 0},
        {"minimum_stitch_length_mm": 2, "maximum_stitch_length_mm": 1},
        {"projection_limit_mm": -1},
        {"maximum_curve_deviation_mm": 0},
        {"corner_detection_angle_deg": -1},
        {"corner_detection_angle_deg": 181},
        {"maximum_generated_stitches": 0},
        {"maximum_generated_stitches": 1_000_001},
        {"maximum_generated_stitches": 3.0},
        {"reverse_direction": 1},
        {"reverse_direction": True, "nearest_endpoint": True},
        {"stitch_distribution_mode": "Unknown"},
        {"maximum_curve_deviation_mm": math.nan},
        {"minimum_stitch_length_mm": math.inf},
        {"maximum_stitch_length_mm": True},
        {"maximum_stitch_length_mm": "1"},
        {"stitch_length_mm": 3},
    ],
)
def test_invalid_options(settings: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        RunningOptions(**settings)


def test_input_contracts() -> None:
    for result in (
        generate(line(2)),
        generate(line(2), single(), source_revision=-1),
        generate(line(2), single(), options=RunningOptions(maximum_stitch_length_mm=2)),
        generate(line(2), single(), options=RunningOptions(minimum_stitch_length_mm=3)),
        generate(line(2), single().model_copy(update={"stitch_length_mm": math.nan})),
        generate(
            line(2),
            TripleRunningParameters(stitch_length_mm=2, repeat_count=3).model_copy(
                update={"repeat_count": 4}
            ),
        ),
    ):
        assert (
            result.status == Status.ERROR and result.diagnostics[0].code == "INVALID_PARAMETERS"
        )
        assert not result.commands and result.statistics is None
    for shape in (
        PolygonGeometry(exterior=rectangle),
        line(1).model_copy(update={"end": p(0)}),
    ):
        result = generate(shape, single())
        assert result.diagnostics[0].code == "INVALID_GEOMETRY"
    bad = EmbroideryObject(
        id="z",
        name="zigzag",
        source_geometry=rectangle,
        thread_id="red",
        parameters=ZigzagParameters(width_mm=2, spacing_mm=1),
    )
    assert generate(bad).status == Status.ERROR
    assert generate(bad, single()).status == Status.ERROR


def test_fragment_roundtrip() -> None:
    obj = EmbroideryObject(
        id="edge",
        name="Contour",
        thread_id="blue",
        parameters=single(),
        source_geometry=rectangle,
        entry=p(40),
        exit=p(40),
    )
    palette = ThreadPalette(
        threads=(
            EmbroideryThread(id="blue", name="Blue", color=ThreadColor.from_hex("#0000FF")),
        )
    )
    design = EmbroideryDesign(
        id="d",
        name="Test",
        revision=7,
        palette=palette,
        layers=(EmbroideryLayer(id="layer", name="Base", objects=(obj,)),),
    )
    before = design.model_dump_json()
    r = generate(obj, source_revision=design.revision)
    assert r == generate(obj, source_revision=7) and design.model_dump_json() == before
    assert (r.source_revision, r.thread_id, r.source_object_id) == (7, "blue", "edge")
    assert r.initial_position == r.final_position == p(40) and r.parameters == obj.parameters
    draft = StitchPlan(
        schema_version=1,
        id="plan",
        source_design_id=design.id,
        source_revision=7,
        initial_position=r.initial_position,
        initial_thread_id=r.thread_id,
        commands=r.commands,
        finalized=False,
    )
    assert draft.statistics.stitches == draft.statistics.total_commands == 56
    with pytest.raises(ValidationError):
        StitchPlan.model_validate({**vars(draft), "finalized": True})
    final = StitchPlan.model_validate(
        {**vars(draft), "commands": (*r.commands, End()), "finalized": True}
    )
    time = datetime(2026, 12, 27, tzinfo=UTC)
    project = EmbroideryProject(
        schema_version=1,
        id="pr",
        name="Example",
        created_at=time,
        updated_at=time,
        design=design,
        stitch_plan=final,
    )
    text = serialize_project(project)
    assert "maximum_generated_stitches" not in text
    assert deserialize_project(text) == project


def test_command_level_issues() -> None:
    obj = EmbroideryObject(
        id="x",
        name="Short",
        thread_id="blue",
        source_geometry=Polyline(points=(p(0), p(0.25)), closed=False),
        parameters=TripleRunningParameters(stitch_length_mm=1, repeat_count=3),
    )
    result = generate(obj, options=RunningOptions(minimum_stitch_length_mm=0.5))
    assert result.statistics.short_stitch_warnings == 3
    for i, issue in enumerate(result.diagnostics):
        assert issue.source_object_id == "x" and issue.stitch_index == i and issue.message
    failure = generate(obj, options=RunningOptions(maximum_generated_stitches=2))
    assert failure.diagnostics[0].source_object_id == "x" and not failure.commands


def test_fixed_redistribute_and_decimal_grid() -> None:
    for mode in ("FIXED_INTERVAL", "BALANCED"):
        opts = RunningOptions(stitch_distribution_mode=mode, minimum_stitch_length_mm=1.5)
        assert lengths(generate(line(10), single(3), options=opts)) == [2.5] * 4
        opts = RunningOptions(stitch_distribution_mode=mode)
        assert lengths(generate(line(2.1), single(0.3), options=opts)) == pytest.approx(
            [0.3] * 7
        )
    opts = RunningOptions(minimum_stitch_length_mm=2.6, maximum_stitch_length_mm=3.5)
    assert lengths(generate(line(10), single(3), options=opts)) == pytest.approx([10 / 3] * 3)


def test_uniform_and_refinement_limits() -> None:
    arch = QuadraticBezierSegment(start=p(0), control=p(5, 10), end=p(10))
    result = generate(arch, single(20), options=RunningOptions(adaptive_sampling=False))
    assert result.diagnostics[0].code == "CURVE_TOLERANCE_CONFLICT" and not result.commands
    for shape in [arch, rectangle]:
        result = generate(
            shape, single(20), options=RunningOptions(maximum_generated_stitches=1)
        )
        assert result.diagnostics[0].code == "GENERATION_LIMIT_EXCEEDED"
    opts = RunningOptions(preserve_corners=False, maximum_generated_stitches=2)
    assert generate(rectangle, single(500), options=opts).status == Status.ERROR
    shallow = QuadraticBezierSegment(start=p(0), control=p(5, 0.001), end=p(10))
    assert (
        len(
            generate(
                shallow, single(5), options=RunningOptions(adaptive_sampling=False)
            ).commands
        )
        == 2
    )
    tiny = CubicBezierSegment(
        start=p(0), control1=p(0, 0.001), control2=p(0.001, 0.001), end=p(0.001)
    )
    assert lengths(generate(tiny, single())) == [0.001]


def test_short_closure_and_adaptive_preference() -> None:
    path = Polyline(points=(p(0), p(5), p(5, 5), p(0, 0.1)), closed=True)
    result = generate(
        path,
        single(),
        options=RunningOptions(minimum_stitch_length_mm=0.5, corner_detection_angle_deg=20),
    )
    assert positions(result)[-2:] == [p(0, 0.1), p(0)]
    assert result.diagnostics[-1].stitch_index == len(result.commands) - 1
    arch = QuadraticBezierSegment(start=p(0), control=p(5, 10), end=p(10))
    opts = RunningOptions(minimum_stitch_length_mm=2, maximum_stitch_length_mm=3)
    refined = generate(arch, single(), options=opts)
    assert refined.status == Status.WARNING and max(lengths(refined)) <= 3
    assert refined.statistics.deviation_bound_mm <= opts.maximum_curve_deviation_mm


def test_precision_and_hard_maximum() -> None:
    for x in [1e-320, 1e-18]:
        r = generate(line(10), single(), options=RunningOptions(maximum_curve_deviation_mm=x))
        assert r.diagnostics[0].code == "NUMERICAL_PRECISION_LIMIT"
    for shape in [line(1), Affine.rotation(33).apply(line(1))]:
        result = generate(
            shape, single(0.1), options=RunningOptions(maximum_stitch_length_mm=0.1)
        )
        assert max(lengths(result)) <= 0.1
        assert result.final_position == shape.end
    opts = RunningOptions(maximum_generated_stitches=5)
    result = generate(
        line(4), TripleRunningParameters(stitch_length_mm=2, repeat_count=3), options=opts
    )
    assert not result.commands and result.diagnostics[0].code == "GENERATION_LIMIT_EXCEEDED"


def test_very_short_corner_and_mandatory_end() -> None:
    path = Polyline(points=(p(0), p(3), p(3, 0.001), p(4, 0.001)), closed=False)
    result = generate(path, single(3), options=RunningOptions(minimum_stitch_length_mm=0.01))
    assert positions(result) == list(path.points)
    assert result.statistics.short_stitch_warnings == 1
    assert result.diagnostics[0].stitch_index == 1
    assert result.statistics.preserved_corners == 2
