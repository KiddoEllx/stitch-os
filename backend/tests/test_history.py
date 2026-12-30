import secrets
from pathlib import Path

import pyembroidery as pe
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.engines.dst import encode
from app.engines.plan_review import EditSource, PlanSnapshot
from app.main import create_app
from app.preview import build_example, example, regenerate
from app.transforms import Transform
from tests.stitch_sequence import design, run
from tests.test_layers import edit as layer_edit
from tests.test_threads import edit as thread_edit


def restore(view: PlanSnapshot) -> PlanSnapshot:
    source = EditSource.model_validate_json(view.edit_source.model_dump_json(exclude_none=True))
    result = regenerate(source)
    assert isinstance(result, PlanSnapshot)
    assert result.edit_source == view.edit_source and result.plan == view.plan
    return result


def check(view: PlanSnapshot, path: Path, stitches: int, changes: int) -> bytes:
    assert view.plan.statistics.stitches == stitches
    assert view.plan.statistics.color_changes == changes
    assert all(block["role"] not in ("TIE_IN", "TIE_OFF") for block in view.provenance)
    payload = encode(view).data
    path.write_bytes(payload)
    raw = pe.read_dst(str(path)).stitches
    assert sum(k == pe.STITCH for _, _, k in raw) == stitches
    assert sum(k == pe.COLOR_CHANGE for _, _, k in raw) == changes
    return payload


def test_resize_restore_bytes(tmp_path: Path) -> None:
    start = example("line")
    wide = regenerate(
        Transform(
            source=start.edit_source,
            revision=start.revision,
            matrix=(2, 0, 0, 1, -10, 0),
            object_ids=["line"],
        )
    )
    states = [start, wide, restore(start), restore(wide)]
    outputs = [
        check(view, tmp_path / f"line-{i}.dst", count, 0)
        for i, (view, count) in enumerate(zip(states, [8, 16, 8, 16], strict=True))
    ]
    assert outputs[:2] == outputs[2:] and outputs[0] != outputs[1]


def test_restore_assignment_and_rgb(tmp_path: Path) -> None:
    d = design(run("a", 0, 4), run("b", 10, 14, thread="B"), run("c", 20, 24))
    original = build_example(d)
    single = regenerate(thread_edit(d, "assign", "A", object_ids=["b"]))
    states = [original, single, restore(original), restore(single)]
    outputs = [
        check(view, tmp_path / f"order-{i}.dst", 6, count)
        for i, (view, count) in enumerate(zip(states, [2, 0, 2, 0], strict=True))
    ]
    assert outputs[:2] == outputs[2:]
    changed = regenerate(
        thread_edit(
            d,
            "edit",
            "A",
            details={"name": "A", "color": {"red": 255, "green": 0, "blue": 128}},
        )
    )
    after = restore(original)
    assert after.palette == original.palette != changed.palette
    assert encode(after).data == encode(changed).data
    assert encode(after).sheet == encode(original).sheet != encode(changed).sheet


def test_restore_transport_blank_hidden_and_invalid(tmp_path: Path) -> None:
    token = secrets.token_urlsafe()
    settings = Settings.from_environment(token).model_copy(update={"database": tmp_path / "db"})
    d = design(run())
    hidden = regenerate(layer_edit(d, "visibility", layer_id="one"))
    blank = EditSource(profile="workspace-v1", design=design())
    url = "/api/v1/preview/restore"
    with TestClient(create_app(settings)) as client:
        assert client.post(url).status_code == 401
        client.headers.update({"Authorization": f"Bearer {token}"})
        for source in (blank, hidden):
            response = client.post(url, json=source.model_dump(mode="json", exclude_none=True))
            assert response.status_code == 200 and "plan" not in response.json()
            assert EditSource.model_validate_json(response.content) == source
        for data in (
            {"design": d.model_dump(mode="json")},
            blank.model_dump(mode="json") | {"profile": "legacy"},
        ):
            assert client.post(url, json=data).status_code == 422
        view = example("motif")
        result = client.post(
            url, json=view.edit_source.model_dump(mode="json", exclude_none=True)
        )
        assert result.status_code == 200
        assert PlanSnapshot.model_validate_json(result.content).plan == view.plan
