import json
from datetime import UTC, datetime, timedelta

import pytest
from pydantic import ValidationError

from app.domain.design import EmbroideryDesign
from app.domain.plan import ColorChange, End, Jump, StitchPlan, Stop, Trim
from app.domain.project import EmbroideryProject
from app.domain.serialization import deserialize_project, serialize_project


def test_empty(empty_project: EmbroideryProject) -> None:
    assert not empty_project.design.layers
    assert not empty_project.design.palette.threads
    assert empty_project.stitch_plan is None
    assert deserialize_project(serialize_project(empty_project)) == empty_project


def test_unvalidated_copies_cannot_bypass_schema(project: EmbroideryProject) -> None:
    bad_design = project.design.model_copy(update={"revision": -1})
    with pytest.raises(ValidationError, match="revision"):
        serialize_project(project.model_copy(update={"design": bad_design}))


def test_reject_silent_timestamp_truncation(project: EmbroideryProject) -> None:
    with pytest.raises(ValidationError, match="fractional"):
        EmbroideryProject.model_validate(
            {**vars(project), "updated_at": "2026-12-27T00:00:00.123456789Z"}
        )


def test_editable_without_stitches(project: EmbroideryProject) -> None:
    editable = EmbroideryProject.model_validate({**vars(project), "stitch_plan": None})
    assert deserialize_project(serialize_project(editable)).design == project.design


def test_counts_and_payloads(plan: StitchPlan) -> None:
    assert plan.statistics.model_dump() == dict(
        total_commands=8, stitches=3, jumps=1, trims=1, color_changes=1, stops=1
    )
    assert isinstance(plan.commands[0], Jump)
    assert isinstance(plan.commands[4], ColorChange)
    assert isinstance(plan.commands[5], Stop)
    assert Trim().model_dump() == {"kind": "TRIM"}
    assert End().model_dump() == {"kind": "END"}


@pytest.mark.parametrize(
    "command",
    [
        {"kind": "STITCH"},
        {"kind": "JUMP"},
        {"kind": "COLOR_CHANGE"},
        {"kind": "COLOR_CHANGE", "thread_id": ""},
        {"kind": "TRIM", "target": {"x": 0, "y": 0}},
        {"kind": "END", "target": {"x": 0, "y": 0}},
        {"kind": "STOP", "thread_id": "x"},
        {"kind": "MOVE"},
        {"kind": "STITCH", "target": {"x": float("inf"), "y": 1}},
        {"target": {"x": 1, "y": 1}},
    ],
)
def test_command_errors(plan: StitchPlan, command: dict[str, object]) -> None:
    with pytest.raises(ValidationError, match=r"commands\.1"):
        StitchPlan.model_validate({**vars(plan), "commands": [Stop(), command, End()]})


def test_draft_and_end(plan: StitchPlan) -> None:
    draft = StitchPlan.model_validate({**vars(plan), "commands": [], "finalized": False})
    assert draft.statistics.total_commands == 0 and draft.statistics.stitches == 0
    for commands in [(), (Trim(),), (End(), End()), (End(), Stop())]:
        with pytest.raises(ValidationError, match="END"):
            StitchPlan.model_validate({**vars(plan), "commands": commands})
    with pytest.raises(ValidationError, match="draft"):
        StitchPlan.model_validate({**vars(draft), "commands": [End()]})


def test_missing_threads(project: EmbroideryProject, plan: StitchPlan) -> None:
    for changes, expected in [
        ({"initial_thread_id": "missing"}, "initial_thread_id"),
        ({"commands": [Trim(), ColorChange(thread_id="missing"), End()]}, r"commands\[1\]"),
    ]:
        with pytest.raises(ValidationError, match=expected):
            EmbroideryProject.model_validate(
                {**vars(project), "stitch_plan": {**vars(plan), **changes}}
            )


def test_plan_lifecycle(
    project: EmbroideryProject, plan: StitchPlan, design: EmbroideryDesign
) -> None:
    assert not plan.is_outdated(design)
    updated = design.revised(name="Edited")
    assert plan.is_outdated(updated)
    stale = EmbroideryProject.model_validate({**vars(project), "design": updated})
    assert deserialize_project(serialize_project(stale)).stitch_plan == plan
    for key, value in [
        ("source_design_id", "another"),
        ("source_revision", 3),
        ("source_revision", -1),
    ]:
        with pytest.raises(ValidationError):
            EmbroideryProject.model_validate(
                {**vars(project), "stitch_plan": {**vars(plan), key: value}}
            )


def test_complete_roundtrip(project: EmbroideryProject) -> None:
    text = serialize_project(project)
    assert "Étoile" in text and "حشوة" in text
    assert "statistics" not in text and "hex" not in text
    restored = deserialize_project(text.encode("utf-8"))
    assert restored == project
    assert serialize_project(restored) == text
    assert restored.stitch_plan.commands[0].target.x == -3.123456789012345
    assert restored.design.metadata["extra"] is None
    for actual, expected in zip(
        restored.stitch_plan.commands, project.stitch_plan.commands, strict=True
    ):
        assert type(actual) is type(expected)
    for a, b in zip(restored.design.layers, project.design.layers, strict=True):
        for obj, original in zip(a.objects, b.objects, strict=True):
            assert type(obj.geometry) is type(original.geometry)
            assert type(obj.parameters) is type(original.parameters)


@pytest.mark.parametrize("bad", [0, 2, "1", True, 1.0, None])
def test_schema_versions(project: EmbroideryProject, bad: object) -> None:
    for location in ("project", "stitch_plan"):
        data = json.loads(serialize_project(project))
        target = data if location == "project" else data[location]
        target["schema_version"] = bad
        with pytest.raises(ValidationError, match="schema_version"):
            deserialize_project(json.dumps(data))


@pytest.mark.parametrize(
    "bad", ["{", b"\xff", "[]", '{"id":1,"id":2}', '{"x":NaN}', '{"x":Infinity}']
)
def test_malformed_json(bad: str | bytes) -> None:
    with pytest.raises(ValueError):
        deserialize_project(bad)


def test_no_data_loss(project: EmbroideryProject) -> None:
    data = json.loads(serialize_project(project))
    for key in ("id", "schema_version", "design", "created_at"):
        with pytest.raises(ValidationError, match=key):
            deserialize_project(json.dumps({k: v for k, v in data.items() if k != key}))
    data["design"]["layers"][0]["objects"][1]["parameters"]["unrecognized"] = 1
    with pytest.raises(ValidationError, match="unrecognized"):
        deserialize_project(json.dumps(data))


def test_time(project: EmbroideryProject) -> None:
    for timestamp in [1, "123456789", "2026-12-27T00:00:00", datetime(2026, 1, 1, tzinfo=UTC)]:
        with pytest.raises(ValidationError, match="updated_at"):
            EmbroideryProject.model_validate({**vars(project), "updated_at": timestamp})
    later = project.updated_at + timedelta(microseconds=1)
    changed = EmbroideryProject.model_validate({**vars(project), "updated_at": later})
    assert deserialize_project(serialize_project(changed)).updated_at == later
