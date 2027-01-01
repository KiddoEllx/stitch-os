import json
import secrets
from collections import Counter
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.domain.plan import Stitch
from app.engines.dst import encode
from app.engines.plan_review import EditSource, PlanSnapshot, Profile
from app.engines.stitch_sequence import SequenceOptions
from app.main import create_app
from app.preview import SEQUENCING, ProfileEdit, build_example, example, regenerate
from app.transforms import Transform
from app.workspace import open_workspace, serialize_workspace
from tests.stitch_sequence import design, run
from tests.test_dst import check_saved
from tests.test_layers import edit as layer_edit
from tests.test_path_edits import edit as path_edit
from tests.test_properties import edit as property_edit
from tests.test_threads import edit as thread_edit

V1: Profile = "workspace-v1"
V2: Profile = "workspace-v2"


def switch(view: PlanSnapshot | EditSource, profile: Profile) -> PlanSnapshot | EditSource:
    source = view if isinstance(view, EditSource) else view.edit_source
    result = regenerate(
        ProfileEdit(source=source, revision=source.design.revision, profile=profile)
    )
    assert result is not None
    return result


def save(view: PlanSnapshot | EditSource) -> bytes:
    return serialize_workspace(view.model_dump_json(exclude_none=True).encode())


def targets(path: Path, view: PlanSnapshot) -> list[int]:
    result = encode(view)
    path.write_bytes(result.data)
    return [x for x, _, _ in check_saved(path, view, result)[:-1]]


def test_profiles_change_only_ties() -> None:
    assert SEQUENCING[V1] == SequenceOptions()
    v1, v2 = (SEQUENCING[p].model_dump() for p in (V1, V2))
    assert {k: v for k, v in v2.items() if v != v1[k]} == {"tie_in": True, "tie_off": True}
    assert v2["tie_length_mm"] == 0.5 and v2["strict_ties"] is False


def test_line_targets(tmp_path: Path) -> None:
    v1 = example("line")
    v2 = switch(v1, V2)
    assert v2.revision == v1.revision + 1
    assert v1.plan.statistics.stitches == 8 and v2.plan.statistics.stitches == 12
    assert targets(tmp_path / "v1.dst", v1) == list(range(25, 201, 25))
    assert targets(tmp_path / "v2.dst", v2) == [5, 0, *range(25, 201, 25), 195, 200]
    assert [len(encode(v).data) for v in (v1, v2)] == [539, 551]
    off = switch(v2, V1)
    assert off.plan.commands == v1.plan.commands and encode(off).data == encode(v1).data


def test_star_counts() -> None:
    v1 = example("motif")
    v2 = switch(v1, V2)
    for view, stitches, size, ties in ((v1, 1964, 7547, 0), (v2, 2280, 8495, 79)):
        stats = view.plan.statistics
        roles = Counter(block["role"] for block in view.provenance)
        assert (stats.stitches, stats.trims, len(encode(view).data)) == (stitches, 78, size)
        assert (roles["TIE_IN"], roles["TIE_OFF"]) == (ties, ties)


def test_saved_before_profiles_is_unchanged() -> None:
    # Written by the application before workspace-v2 existed.
    data = (Path(__file__).parent / "fixtures/workspace_v1.stitchos").read_bytes()
    view = open_workspace(data)
    assert view.edit_source.profile == V1 and view.plan.statistics.stitches == 8
    assert save(view) == data


def test_v2_save_reopen_and_restore() -> None:
    v2 = switch(example("line"), V2)
    data = save(v2)
    restored = open_workspace(data)
    assert restored == v2 and save(restored) == data
    assert json.loads(data)["source"]["profile"] == V2
    assert json.loads(data)["options"]["sequencing"]["tie_off"] is True
    # Undo and redo restore the complete source.
    assert regenerate(v2.edit_source) == v2
    before = example("line")
    assert regenerate(before.edit_source) == before
    blank = EditSource(profile=V2, design=design())
    assert open_workspace(save(blank)) == blank
    toggled = switch(blank, V1)
    assert isinstance(toggled, EditSource) and toggled.profile == V1
    assert toggled.design.revision == blank.design.revision + 1


@pytest.mark.parametrize("profile", [V1, V2])
def test_every_edit_keeps_the_profile(profile: Profile) -> None:
    d = design(run())
    source = EditSource(profile=profile, design=d)
    move = Transform(
        source=source, revision=d.revision, object_ids=("run",), matrix=(1, 0, 0, 1, 3, 0)
    )
    details = {"name": "New", "color": {"red": 1, "green": 2, "blue": 3}}
    edits = [
        move,
        path_edit(d, "run"),
        layer_edit(d, "duplicate", object_ids=["run"]),
        property_edit(d, "run", stitch_length_mm=1.5),
        thread_edit(d, "create", None, details=details),
    ]
    for item in edits:
        view = regenerate(item.model_copy(update={"source": source}))
        assert view.edit_source.profile == profile, type(item)
        ties = [b for b in view.provenance if b["role"] in ("TIE_IN", "TIE_OFF")]
        assert bool(ties) == (profile == V2), type(item)
    hide = layer_edit(d, "visibility", object_ids=["run"])
    hidden = regenerate(hide.model_copy(update={"source": source}))
    assert isinstance(hidden, EditSource) and hidden.profile == profile


def test_omitted_ties_reach_the_viewer(monkeypatch: pytest.MonkeyPatch) -> None:
    short = SequenceOptions(tie_in=True, tie_off=True, maximum_tie_stitch_length_mm=1e-10)
    monkeypatch.setitem(SEQUENCING, V2, short)
    view = build_example(example("line").edit_source.design, V2)
    assert [d["code"] for d in view.diagnostics] == ["TIE_OMITTED"] * 2
    assert view.plan.commands == example("line").plan.commands


def test_mixed_profiles_and_options_are_rejected() -> None:
    v1 = example("line")
    v2 = switch(v1, V2)
    one, two = json.loads(save(v1)), json.loads(save(v2))
    cases = [
        one | {"options": two["options"]},
        two | {"options": one["options"]},
        one | {"source": one["source"] | {"profile": V2}},
        two | {"source": two["source"] | {"profile": V1}},
    ]
    for name in ("workspace-v3", "", None, 2, [], {}):
        cases.append(two | {"source": two["source"] | {"profile": name}})
    cases.append(two | {"source": {"design": two["source"]["design"]}})
    for key, value in (
        ("tie_in", False),
        ("tie_off", False),
        ("tie_in", 1),
        ("strict_ties", True),
        ("tie_length_mm", 0.6),
    ):
        options = json.loads(json.dumps(two["options"]))
        options["sequencing"][key] = value
        cases.append(two | {"options": options})
    for doc in cases:
        with pytest.raises(ValueError):
            open_workspace(json.dumps(doc).encode())
    # Profile and options agree, but the plan was sewn without ties. The profile wins.
    unsewn = one | {"source": one["source"] | {"profile": V2}, "options": two["options"]}
    reopened = open_workspace(json.dumps(unsewn).encode())
    assert reopened.saved_stitches == 8 and reopened.plan.statistics.stitches == 12
    # A snapshot cannot be relabeled on save.
    relabeled = v1.model_copy(
        update={"edit_source": v1.edit_source.model_copy(update={"profile": V2})}
    )
    with pytest.raises(ValueError, match="does not match"):
        save(relabeled)


def test_profile_edit_guards_and_transport(tmp_path: Path) -> None:
    source = example("line").edit_source
    edit = ProfileEdit(source=source, revision=1, profile=V1)
    assert regenerate(edit) is None
    with pytest.raises(ValueError, match="Stale"):
        regenerate(edit.model_copy(update={"revision": 0, "profile": V2}))
    token = secrets.token_urlsafe()
    settings = Settings.from_environment(token).model_copy(update={"database": tmp_path / "db"})
    url = "/api/v1/preview/profile"
    body = edit.model_dump(mode="json", exclude_none=True)
    with TestClient(create_app(settings)) as client:
        assert client.post(url, json=body).status_code == 401
        client.headers.update({"Authorization": f"Bearer {token}"})
        same = client.post(url, json=body)
        assert same.status_code == 200 and not same.content
        response = client.post(url, json=body | {"profile": V2})
        view = PlanSnapshot.model_validate_json(response.content)
        assert view == switch(example("line"), V2)
        assert sum(isinstance(c, Stitch) for c in view.plan.commands) == 12
        for invalid in ({"profile": "workspace-v3"}, {"profile": None}, {"tie_in": True}):
            failed = client.post(url, json=body | invalid)
            assert failed.status_code == 422
            assert failed.text == "Invalid lock stitch setting."
