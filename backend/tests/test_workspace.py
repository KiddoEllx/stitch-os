import json
import secrets
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.domain.geometry import CubicBezierSegment, LineSegment, SatinColumn, VectorPath
from app.engines.dst import encode
from app.engines.plan_review import EditSource, PlanSnapshot
from app.main import create_app
from app.preview import build_example, example, reference, regenerate
from app.workspace import MAX_WORKSPACE, open_workspace, serialize_workspace
from tests.stitch_sequence import design, layer, run
from tests.tatami_fill import pt
from tests.test_digitize import change, manual


def mixed() -> PlanSnapshot:
    def rail(y: float) -> VectorPath:
        segment = CubicBezierSegment(
            start=pt(0, y), control1=pt(5, y + 2), control2=pt(15, y + 2), end=pt(20, y)
        )
        return VectorPath(segments=(segment,), closed=False)

    column = SatinColumn(
        left_rail=rail(0),
        right_rail=rail(4),
        guides=tuple(
            LineSegment(start=pt(x, y), end=pt(x, y + 4))
            for x, y in [(5, 1.18), (10, 1.5), (15, 1.18)]
        ),
    )
    first = change(design(), manual)
    second = change(first.edit_source.design, column)
    objects = second.edit_source.design.layers[0].objects
    reversed_view = change(second.edit_source.design, "reverse", objects[-1].id)
    base = reversed_view.edit_source.design
    area = reference().layers[0].objects[0]
    rotated = area.model_copy(
        update={"parameters": area.parameters.model_copy(update={"angle_deg": 90})}
    )
    hidden = layer("hidden", run("hidden-line")).model_copy(
        update={"visible": False, "locked": True}
    )
    return build_example(
        base.revised(
            layers=(
                *base.layers,
                layer("fill", rotated),
                hidden,
                layer("last", run(thread="B")),
            )
        )
    )


def save(view: PlanSnapshot | EditSource) -> bytes:
    return serialize_workspace(view.model_dump_json(exclude_none=True).encode())


def test_reference_sizing_and_saves_use_exact_generated_bytes(tmp_path: Path) -> None:
    token = secrets.token_urlsafe()
    settings = Settings.from_environment(token).model_copy(update={"database": tmp_path / "db"})
    url = "/api/v1/preview/"
    with TestClient(create_app(settings)) as client:
        assert client.post(url + "workspace-size").status_code == 401
        client.headers.update({"Authorization": f"Bearer {token}"})
        data = client.post(url + "line").content
        expected = serialize_workspace(data)
        # A newer preview can be discarded by the viewer after generation.
        assert client.post(url + "hole").status_code == 200
        with patch("app.workspace.regenerate", wraps=regenerate) as build:
            assert client.post(url + "workspace-size", content=data).json() == len(expected)
            assert client.post(url + "serialize", content=data).content == expected
            build.assert_not_called()
            changed = json.loads(data)
            changed["plan"]["commands"][0]["target"]["x"] += 0.1
            assert client.post(url + "serialize", json=changed).status_code == 422
            build.assert_called_once()
        assert client.post(url + "workspace-size", content=b"{}").status_code == 422


def test_mixed_round_trip() -> None:
    view = mixed()
    stored = save(view)
    restored = open_workspace(stored)
    assert restored == view
    assert save(restored) == stored
    assert encode(restored).data == encode(view).data
    assert encode(restored).sheet == encode(view).sheet
    assert json.loads(stored)["options"]["sequencing"]["tie_in"] is False
    base = restored.edit_source.design
    obj = base.layers[0].objects[-1]
    assert len(obj.geometry.guides) == 3
    changed = change(base, obj.geometry.model_copy(update={"guides": ()}), obj.id)
    assert changed.edit_source.design.layers[0].objects[-1].geometry.guides == ()
    assert regenerate(restored.edit_source) == view


def test_empty_and_hidden() -> None:
    hidden = layer("hidden", run()).model_copy(update={"visible": False})
    for base in (design(), design().revised(layers=(hidden,))):
        source = EditSource(profile="workspace-v1", design=base)
        data = save(source)
        assert json.loads(data)["stitch_plan"] is None
        assert open_workspace(data) == source


def test_corruption_and_missing_settings_are_rejected() -> None:
    data = save(example("line"))
    for invalid in (
        b"{",
        b"\xff",
        b" " * (MAX_WORKSPACE + 1),
        b'{"workspace_version":1,"workspace_version":1}',
        data.replace(b'"workspace_version":1', b'"workspace_version":2'),
        data.replace(b'"tie_off":false,', b""),
        data.replace(b'"visible":true,', b""),
        data.replace(b'"tie_in":false', b'"tie_in":true'),
        data.replace(b'"thread_id":"A"', b'"thread_id":"bad"'),
        data.replace(b'"source_revision":1', b'"source_revision":2'),
        data.replace(b'"workspace-v1"', b'"future"'),
    ):
        with pytest.raises(ValueError):
            open_workspace(invalid)
    doc = json.loads(data)
    doc["stitch_plan"] = None
    with pytest.raises(ValueError, match="does not match"):
        open_workspace(json.dumps(doc).encode())
    with pytest.raises(ValueError, match="read-only"):
        save(example("line").model_copy(update={"edit_source": None}))


def older(data: bytes) -> bytes:
    """A valid file whose stitches another engine version placed differently."""
    doc = json.loads(data)
    commands = doc["stitch_plan"]["commands"]
    commands[0]["target"]["x"] += 0.1
    del commands[1]
    return json.dumps(doc).encode()


def test_changed_engine_output_is_regenerated_with_a_warning(tmp_path: Path) -> None:
    view = example("line")
    data = older(save(view))
    restored = open_workspace(data)
    assert restored.saved_stitches == view.plan.statistics.stitches - 1
    assert restored.model_copy(update={"saved_stitches": None}) == view
    assert encode(restored).data == encode(view).data
    # Saving writes the regenerated plan, and the warning never enters the file.
    assert save(restored) == save(view)
    assert open_workspace(save(restored)).saved_stitches is None

    token = secrets.token_urlsafe()
    settings = Settings.from_environment(token).model_copy(update={"database": tmp_path / "db"})
    url = "/api/v1/preview/"
    with TestClient(create_app(settings)) as client:
        client.headers.update({"Authorization": f"Bearer {token}"})
        opened = client.post(url + "workspace", content=data)
        assert opened.json()["saved_stitches"] == 7
        assert client.post(url + "serialize", content=opened.content).content == save(view)
        assert client.post(url + "dst", content=opened.content).status_code == 200
        intact = client.post(url + "workspace", content=save(view))
        assert "saved_stitches" not in intact.json()


def test_differing_plan_does_not_hide_damage() -> None:
    doc = json.loads(older(save(example("line"))))
    plan, (layer,) = doc["stitch_plan"], doc["source"]["design"]["layers"]
    for invalid in (
        doc | {"stitch_plan": plan | {"finalized": False}},
        doc | {"stitch_plan": plan | {"source_revision": 2}},
        doc | {"stitch_plan": plan | {"initial_thread_id": "missing"}},
        doc | {"stitch_plan": plan | {"commands": plan["commands"][:-1]}},
        doc | {"stitch_plan": plan | {"commands": [{"kind": "STITCH"}, *plan["commands"]]}},
    ):
        with pytest.raises(ValueError):
            open_workspace(json.dumps(invalid).encode())
    layer["visible"] = False
    with pytest.raises(ValueError, match="hidden source"):
        open_workspace(json.dumps(doc).encode())
