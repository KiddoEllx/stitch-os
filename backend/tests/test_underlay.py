"""Underlay through sequencing, editing, files, recovery and DST."""

import json
import secrets
from collections import Counter
from dataclasses import replace
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.domain.design import EmbroideryDesign
from app.domain.parameters import SatinStitchParameters, Underlay, UnderlayLayer
from app.engines import satin_stitch
from app.engines.dst import encode
from app.engines.plan_review import EditSource, PlanSnapshot
from app.engines.stitch_sequence import SequenceOptions, replay, sequence
from app.main import create_app
from app.preview import ProfileEdit, build_example, example, regenerate
from app.workspace import open_workspace, serialize_workspace
from benchmarks import underlay_sewout
from benchmarks.underlay_sewout import CHOICES as SEWOUT
from benchmarks.underlay_sewout import sample, write
from tests.satin_stitch import params, straight
from tests.stitch_sequence import design, fill, generated, run, satin
from tests.test_dst import check_saved
from tests.test_properties import edit

EDGE = {"kind": "EDGE_RUN", "stitch_length_mm": 2.5, "inset_mm": 0.5}
ZIGZAG = {"kind": "ZIGZAG", "stitch_length_mm": 2.5, "spacing_mm": 2.0, "inset_mm": 0.5}
CENTER = {"kind": "CENTER_RUN", "stitch_length_mm": 2.5, "inset_mm": 0.5}
CHOICES = [[CENTER], [EDGE], [ZIGZAG], [EDGE, ZIGZAG]]


def column() -> EmbroideryDesign:
    obj = satin().model_copy(
        update={"source_geometry": straight(4, 20), "parameters": params(0.25, 7)}
    )
    return design(obj)


def save(view: PlanSnapshot | EditSource) -> bytes:
    return serialize_workspace(view.model_dump_json(exclude_none=True).encode())


def settings(view: PlanSnapshot) -> Underlay:
    (obj,) = [
        o
        for x in view.edit_source.design.layers
        for o in x.objects
        if isinstance(o.parameters, SatinStitchParameters)
    ]
    return obj.parameters.underlay


def roles(view: PlanSnapshot) -> list[str]:
    return [b["role"] for b in view.provenance]


@pytest.mark.parametrize("layers", CHOICES)
def test_round_trip_undo_and_dst(tmp_path: Path, layers: list[dict]) -> None:
    before = build_example(column())
    view = regenerate(edit(column(), "satin", underlay=layers))
    assert roles(view) == ["UNDERLAY", "SOURCE", "END"]
    under, top, _ = view.provenance
    assert view.plan.commands[top["start"] :] == before.plan.commands
    assert view.plan.commands[under["stop"] - 1].target == before.plan.initial_position
    data = save(view)
    restored = open_workspace(data)
    assert restored == view and save(restored) == data
    path = tmp_path / "underlay.dst"
    result = encode(restored)
    path.write_bytes(result.data)
    # Compares the independent reader with every plan command.
    check_saved(path, restored, result)
    # History and recovery restore a complete source.
    undone = regenerate(before.edit_source)
    assert undone == before and encode(undone).data == encode(before).data
    assert regenerate(view.edit_source) == view


def test_ties_surround_the_whole_object() -> None:
    source = regenerate(edit(column(), "satin", underlay=[EDGE])).edit_source
    view = regenerate(
        ProfileEdit(source=source, revision=source.design.revision, profile="workspace-v2")
    )
    assert roles(view) == ["TIE_IN", "UNDERLAY", "SOURCE", "TIE_OFF", "END"]
    start = view.plan.initial_position
    assert view.plan.commands[1].target == start


def test_mixed_objects_have_no_control_between_underlay_and_top() -> None:
    obj = column().layers[0].objects[0]
    obj = obj.model_copy(
        update={
            "parameters": obj.parameters.model_copy(
                update={"underlay": Underlay(layers=(UnderlayLayer(**ZIGZAG),))}
            )
        }
    )
    d = design(run(), obj, fill())
    results = [
        *generated(run()),
        satin_stitch.generate(obj, source_revision=7),
        *generated(fill()),
    ]
    options = SequenceOptions(tie_in=True, tie_off=True, stop_after=("satin",))
    r = sequence(d, results, options=options)
    order = [b.role for b in r.provenance]
    i = order.index("UNDERLAY")
    assert order[i - 1 : i + 2] == ["TIE_IN", "UNDERLAY", "SOURCE"]
    assert order.count("STOP") == 1 and order[i + 2] != "TIE_IN"
    stats = r.statistics
    assert stats.underlay_stitches == len(results[1].underlay)
    assert stats.original_stitches == sum(x.statistics.stitch_count for x in results)
    audited = replay(r.plan, d, results, options=options)
    assert audited == r
    # A moved underlay needle is caught.
    k = r.provenance[i].start
    commands = list(r.plan.commands)
    target = commands[k].target
    commands[k] = commands[k].model_copy(
        update={"target": target.model_copy(update={"x": target.x + 0.01})}
    )
    changed = r.plan.model_copy(update={"commands": tuple(commands)})
    assert replay(changed, d, results, options=options).diagnostics[-1].code == (
        "SOURCE_MISMATCH"
    )


def test_underlay_must_end_at_the_top_start() -> None:
    obj = regenerate(edit(column(), "satin", underlay=[EDGE])).edit_source.design
    result = satin_stitch.generate(obj.layers[0].objects[0], source_revision=obj.revision)
    broken = replace(result, underlay=result.underlay[:-1])
    r = sequence(obj, [broken])
    assert r.plan is None and r.diagnostics[-1].code == "ENDPOINT_MISMATCH"


@pytest.mark.parametrize(
    ("layers", "key", "value"),
    [
        ([CENTER], "stitch_length_mm", 1.5),
        ([CENTER], "inset_mm", 0.8),
        ([EDGE], "stitch_length_mm", 1.5),
        ([EDGE], "inset_mm", 0.8),
        ([ZIGZAG], "stitch_length_mm", 1.5),
        ([ZIGZAG], "spacing_mm", 3.0),
        ([ZIGZAG], "inset_mm", 0.8),
    ],
)
def test_each_value_edits_saves_and_undoes(layers: list[dict], key: str, value: float) -> None:
    first = regenerate(edit(column(), "satin", underlay=layers))
    patch = [{"kind": layers[0]["kind"], key: value}]
    second = regenerate(edit(first.edit_source.design, "satin", underlay=patch))
    assert second.plan.commands != first.plan.commands
    expected = Underlay(layers=(UnderlayLayer(**{**layers[0], key: value}),))
    assert settings(second) == expected
    assert settings(open_workspace(save(second))) == expected
    assert regenerate(first.edit_source) == first
    for bad in (0, -1, None, "x"):
        with pytest.raises(ValueError):
            regenerate(
                edit(
                    second.edit_source.design,
                    "satin",
                    underlay=[{"kind": layers[0]["kind"], key: bad}],
                )
            )


def test_patch_guards() -> None:
    d = design(run(), column().layers[0].objects[0], fill())
    with pytest.raises(ValueError, match="Satin and Tatami only"):
        regenerate(edit(d, "run", underlay=[EDGE]))
    tatami = {"kind": "TATAMI", "stitch_length_mm": 2.5, "spacing_mm": 2.0}
    with pytest.raises(ValueError, match="not available on Satin"):
        regenerate(edit(d, "satin", underlay=[tatami]))
    for bad in ([], [{"kind": "EDGE_RUN"}], [{"kind": "NONE"}, EDGE], None):
        with pytest.raises(ValidationError):
            regenerate(edit(d, "satin", underlay=bad))
    # Unchanged None is not an edit.
    assert regenerate(edit(d, "satin", underlay=[{"kind": "NONE"}])) is None


def test_skipped_layer_reaches_the_viewer() -> None:
    obj = column().layers[0].objects[0].model_copy(update={"source_geometry": straight(1, 20)})
    view = regenerate(edit(design(obj), "satin", underlay=[EDGE]))
    assert roles(view) == ["SOURCE", "END"]
    issue = [d for d in view.diagnostics if d["code"] == "UNDERLAY_SKIPPED"]
    assert len(issue) == 1 and issue[0]["source_object_id"] == "satin"
    assert open_workspace(save(view)) == view


def test_default_is_none_and_old_layers_keep_their_shape() -> None:
    layer = UnderlayLayer(kind="NONE")
    old = {"kind": "NONE", "stitch_length_mm": None, "spacing_mm": None}
    assert layer.model_dump(mode="json") == old
    assert json.loads(layer.model_dump_json()) == old
    assert UnderlayLayer(**EDGE).model_dump()["inset_mm"] == 0.5
    with pytest.raises(ValidationError):
        UnderlayLayer(kind="NONE", inset_mm=0.5)
    for kind in ("motif", "hole", "line"):
        view = example(kind)
        assert "UNDERLAY" not in Counter(roles(view)) and b'"inset_mm"' not in save(view)


def test_satin_file_saved_before_insets_is_unchanged() -> None:
    # Written by the application before underlay generation existed.
    data = (Path(__file__).parent / "fixtures/satin_before_underlay.stitchos").read_bytes()
    view = open_workspace(data)
    assert b'"underlay":{"layers":[{"kind":"NONE","stitch_length_mm":null' in data
    assert save(view) == data
    # An explicit empty inset is not a shape that any version writes.
    marker = b'"stitch_length_mm":null,"spacing_mm":null'
    with pytest.raises(ValueError):
        open_workspace(data.replace(marker, marker + b',"inset_mm":null'))


def test_exportable_edge_run_file_is_unchanged() -> None:
    # Written before tiny Edge run stitches were merged. Its lanes never had any.
    data = (Path(__file__).parent / "fixtures/satin_edge_run.stitchos").read_bytes()
    view = open_workspace(data)
    assert "UNDERLAY" in roles(view)
    assert save(view) == data
    assert encode(view).data


def test_transport_keeps_the_last_plan(tmp_path: Path) -> None:
    token = secrets.token_urlsafe()
    config = Settings.from_environment(token).model_copy(update={"database": tmp_path / "db"})
    with TestClient(create_app(config)) as client:
        client.headers.update({"Authorization": f"Bearer {token}"})
        url = "/api/v1/preview/"
        body = edit(column(), "satin", underlay=[EDGE]).model_dump(
            mode="json", exclude_unset=True
        )
        good = client.post(url + "properties", json=body)
        assert good.status_code == 200
        view = PlanSnapshot.model_validate_json(good.content)
        body["properties"] = {"underlay": [{**EDGE, "inset_mm": 0}]}
        bad = client.post(url + "properties", json=body)
        assert bad.status_code == 422 and "stitch settings" in bad.text
        saved = client.post(url + "serialize", content=good.content).content
        assert client.post(url + "workspace", content=saved).content == good.content
        assert client.post(url + "dst", content=good.content).content.endswith(
            encode(view).data
        )


def test_sewout_script_places_every_choice_side_by_side(tmp_path: Path) -> None:
    d = sample()
    assert [o.name for o in d.layers[0].objects] == list(SEWOUT)
    lefts = [o.geometry.left_rail.segments[0].start.x for o in d.layers[0].objects]
    assert lefts == [0, 12, 24, 36, 48]
    report = write(tmp_path, d)
    counts = [c["underlay_stitches"] for c in report["columns_left_to_right"]]
    assert counts[0] == 0 and min(counts[1:]) > 0 and report["warnings"] == []
    data = (tmp_path / "underlay-sewout.dst").read_bytes()
    view = open_workspace((tmp_path / "underlay-sewout.stitchos").read_bytes())
    result = encode(view)
    check_saved(tmp_path / "underlay-sewout.dst", view, result)
    # The operator sees the same checks as in the export dialog.
    assert report["operator_checks"] == list(result.report.warnings)
    assert any("Hoop fit unverified" in check for check in report["operator_checks"])
    saved = json.loads((tmp_path / "columns.json").read_text(encoding="utf8"))
    assert saved["operator_checks"] == report["operator_checks"]
    assert write(tmp_path, d) == report
    assert (tmp_path / "underlay-sewout.dst").read_bytes() == data


def test_sewout_script_prints_the_checks_of_each_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(underlay_sewout, "ROOT", tmp_path / "backend")
    monkeypatch.setattr("sys.argv", ["underlay_sewout"])
    underlay_sewout.main()
    _, satin_part, fill_part = capsys.readouterr().out.split("check before sewing:\n")
    (folder,) = (tmp_path / ".tools").iterdir()
    for name, part in (("columns.json", satin_part), ("fills.json", fill_part)):
        checks = json.loads((folder / name).read_text(encoding="utf8"))["operator_checks"]
        printed = [line[2:] for line in part.splitlines() if line.startswith("- ")]
        assert checks and printed == checks
