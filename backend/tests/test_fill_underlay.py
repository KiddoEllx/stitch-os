"""Tatami underlay through sequencing, editing, files, recovery and DST."""

import secrets
from dataclasses import replace
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.domain.design import EmbroideryDesign, EmbroideryObject
from app.domain.parameters import Underlay, UnderlayLayer
from app.domain.plan import Stitch
from app.engines import plan_review, tatami_fill
from app.engines.dst import encode
from app.engines.plan_review import EditSource, PlanSnapshot
from app.engines.stitch_sequence import BoundResult, SequenceOptions, replay, sequence
from app.geometry import _geos as geo
from app.main import create_app
from app.preview import ProfileEdit, build_example, reference, regenerate
from app.workspace import open_workspace, serialize_workspace
from benchmarks.underlay_sewout import FILL_CHOICES, fill_sample, write_fills
from tests.stitch_sequence import design, fill, generated, run
from tests.tatami_fill import box, holed, opts, pt, ring
from tests.test_dst import check_saved
from tests.test_properties import edit

EDGE = {"kind": "EDGE_RUN", "stitch_length_mm": 3.0, "inset_mm": 0.5}
FILL = {"kind": "TATAMI", "stitch_length_mm": 3.0, "spacing_mm": 3.0, "inset_mm": 0.5}
NONE = {"kind": "NONE"}
CHOICES = [[EDGE], [FILL], [EDGE, FILL]]


def save(view: PlanSnapshot | EditSource) -> bytes:
    return serialize_workspace(view.model_dump_json(exclude_none=True).encode())


def put(view: PlanSnapshot, *layers: dict, **patch: object) -> PlanSnapshot:
    d = view.edit_source.design
    return regenerate(edit(d, d.layers[0].objects[0].id, underlay=list(layers), **patch))


def settings(view: PlanSnapshot) -> Underlay:
    return view.edit_source.design.layers[0].objects[0].parameters.underlay


def with_layers(obj: EmbroideryObject, *layers: dict) -> EmbroideryObject:
    underlay = Underlay(layers=tuple(UnderlayLayer(**x) for x in layers))
    return obj.model_copy(
        update={"parameters": obj.parameters.model_copy(update={"underlay": underlay})}
    )


def roles(view: PlanSnapshot) -> list[str]:
    return [b["role"] for b in view.provenance]


def counts(view: PlanSnapshot) -> tuple[int, int]:
    return view.plan.statistics.trims, view.plan.statistics.jumps


SHAPES = {
    "solid": reference(False),
    "hole": reference(True),
    "45 degrees": design(fill(holed())),
    "small": design(fill(box(w=1.4, h=1.4))),
}


@pytest.mark.parametrize("layers", CHOICES)
@pytest.mark.parametrize("name", SHAPES)
def test_round_trip_undo_recovery_and_dst(tmp_path: Path, name: str, layers: list) -> None:
    before = build_example(SHAPES[name])
    patch = {"angle_deg": 45} if name == "45 degrees" else {}
    plain = put(before, NONE, **patch) or before
    view = put(before, *layers, **patch)
    order = roles(view)
    last = max(i for i, r in enumerate(order) if r == "UNDERLAY")
    assert order.index("SOURCE") > last
    # The top stitches are the ones sewn without underlay.
    start = view.provenance[order.index("SOURCE")]["start"]
    assert view.plan.commands[start:] == plain.plan.commands
    data = save(view)
    restored = open_workspace(data)
    assert restored == view and save(restored) == data
    path = tmp_path / "underlay.dst"
    result = encode(restored)
    path.write_bytes(result.data)
    # Compares the independent reader with every plan command.
    check_saved(path, restored, result)
    # Undo and recovery both restore a complete source.
    undone = regenerate(before.edit_source)
    assert undone == before and encode(undone).data == encode(before).data
    assert regenerate(view.edit_source) == view
    assert (
        regenerate(EditSource.model_validate_json(view.edit_source.model_dump_json())) == view
    )


def test_none_keeps_the_reference_files() -> None:
    for hole, size in ((False, 692), (True, 728)):
        before = build_example(reference(hole))
        on = put(before, EDGE, FILL)
        off = put(on, NONE)
        assert off.plan.commands == before.plan.commands
        assert len(encode(off).data) == len(encode(before).data) == size


def test_hole_example_trims_and_jumps() -> None:
    before = build_example(reference(True))
    assert counts(before) == (4, 13)
    # No trims. The first jump leads from the unchanged start to the underlay.
    for layers, jumps in (([EDGE], 16), ([FILL], 16), ([EDGE, FILL], 18)):
        assert counts(put(before, *layers)) == (4, jumps)


def test_ties_surround_each_run() -> None:
    source = put(build_example(reference(True)), EDGE, FILL).edit_source
    view = regenerate(
        ProfileEdit(source=source, revision=source.design.revision, profile="workspace-v2")
    )
    order = roles(view)
    assert order[:3] == ["JUMP", "TIE_IN", "UNDERLAY"]
    for i, role in enumerate(order):
        if role == "TRIM":
            assert order[i - 1] == "TIE_OFF"
    assert open_workspace(save(view)) == view
    assert encode(view).data


@pytest.mark.parametrize(
    ("layers", "index", "key", "value"),
    [
        ([EDGE], 0, "stitch_length_mm", 2.0),
        ([EDGE], 0, "inset_mm", 0.8),
        ([FILL], 0, "stitch_length_mm", 2.0),
        ([FILL], 0, "spacing_mm", 2.0),
        ([FILL], 0, "inset_mm", 0.8),
        ([EDGE, FILL], 1, "spacing_mm", 1.5),
    ],
)
def test_each_value_edits_saves_and_undoes(
    layers: list[dict], index: int, key: str, value: float
) -> None:
    first = put(build_example(reference(True)), *layers)
    patch = [{"kind": x["kind"]} for x in layers]
    patch[index][key] = value
    second = put(first, *patch)
    assert second.plan.commands != first.plan.commands
    changed = [UnderlayLayer(**x) for x in layers]
    changed[index] = UnderlayLayer(**{**layers[index], key: value})
    assert settings(second) == Underlay(layers=tuple(changed))
    assert settings(open_workspace(save(second))) == settings(second)
    assert regenerate(first.edit_source) == first
    invalid = [0, -1, None, "x"]
    if key == "stitch_length_mm":
        invalid.append(4.01)
    for bad in invalid:
        patch[index][key] = bad
        with pytest.raises(ValueError):
            put(second, *patch)


@pytest.mark.parametrize(("kind", "name"), [("CENTER_RUN", "Center run"), ("ZIGZAG", "Zigzag")])
def test_satin_layers_are_rejected(kind: str, name: str) -> None:
    layer = {"kind": kind, "stitch_length_mm": 2.5}
    if kind == "ZIGZAG":
        layer["spacing_mm"] = 2.0
    message = f"{name} underlay is not available on Tatami. Choose Edge run, Fill"
    with pytest.raises(ValueError, match=message):
        put(build_example(reference(False)), layer)


@pytest.mark.parametrize("compensation", [0.4, -0.3, -0.8])
def test_compensated_fill_sews_and_reopens(compensation: float) -> None:
    d = design(with_layers(fill(holed(), comp=compensation), EDGE, FILL))
    view = build_example(d)
    assert roles(view).count("UNDERLAY") >= 2
    assert open_workspace(save(view)) == view
    assert encode(view).data


def test_skipped_and_partial_layers_reach_the_viewer() -> None:
    view = put(build_example(design(fill(box(w=0.9, h=0.9)))), EDGE, FILL)
    assert "UNDERLAY" not in roles(view)
    skipped = [d for d in view.diagnostics if d["code"] == "UNDERLAY_SKIPPED"]
    assert [d["source_object_id"] for d in skipped] == ["fill", "fill"]
    assert "too small for a 0.5 mm inset" in skipped[0]["message"]
    assert open_workspace(save(view)) == view
    # A 0.8 mm neck joins two squares that do fit.
    neck = ring(
        (0, 0), (10, 0), (10, 4.6), (16, 4.6), (16, 0), (26, 0), (26, 10), (16, 10), (16, 5.4),
        (10, 5.4), (10, 10), (0, 10),
    )  # fmt: skip
    area = box().model_copy(update={"exterior": neck})
    view = put(build_example(design(fill(area))), FILL)
    assert "UNDERLAY" in roles(view)
    partial = [d for d in view.diagnostics if d["code"] == "UNDERLAY_PARTIAL"]
    assert len(partial) == 1 and partial[0]["source_object_id"] == "fill"
    # A 2 mm arm between two rows. The warning is recomputed on opening, never saved.
    arm = ring((0, 0), (20, 0), (20, 10), (3.6, 10), (3.6, 30), (1.6, 30), (1.6, 10), (0, 10))
    area = box().model_copy(update={"exterior": arm})
    view = put(build_example(design(fill(area))), FILL)
    partial = [d for d in view.diagnostics if d["code"] == "UNDERLAY_PARTIAL"]
    assert len(partial) == 1 and "without rows" in partial[0]["message"]
    assert b"without rows" not in save(view) and open_workspace(save(view)) == view
    assert encode(view).data


def test_regions_are_reached_by_jumps_only() -> None:
    areas = (box(), box(x=30))
    obj = with_layers(fill(), EDGE, FILL)
    result = tatami_fill.generate(areas, obj.parameters, options=opts())
    d = design(obj)
    bound = BoundResult(result, obj.id, 7, "A")
    options = SequenceOptions(tie_in=True, tie_off=True)
    r = sequence(d, [bound], options=options)
    assert r.plan is not None, r.diagnostics
    assert replay(r.plan, d, [bound], options=options) == r
    order = [(b.role, b.source.region_id) for b in r.provenance]
    under = [region for role, region in order if role == "UNDERLAY"]
    assert under == [0, 0, 1, 1]
    last = max(i for i, x in enumerate(order) if x[0] == "UNDERLAY")
    assert order.index(("SOURCE", 0)) > last
    position = r.plan.initial_position
    shapes = [geo.polygon(a, 0.01) for a in areas]
    for command in r.plan.commands:
        if isinstance(command, Stitch):
            line = geo.sh.LineString([geo.xy(position), geo.xy(command.target)])
            assert any(s.covers(line) for s in shapes)
        position = getattr(command, "target", position)


def test_islands_are_separate_even_between_underlay_and_rows() -> None:
    areas = (box(), box(x=30))
    obj = with_layers(fill(), EDGE)
    result = tatami_fill.generate(areas, obj.parameters, options=opts())
    bound = BoundResult(result, obj.id, 7, "A")
    d = design(obj)

    def controls(**options: bool) -> list[str]:
        chosen = SequenceOptions(trim_excluded=False, trim_unknown=False, **options)
        r = sequence(d, [bound], options=chosen)
        assert r.plan is not None, r.diagnostics
        assert replay(r.plan, d, [bound], options=chosen) == r
        order = [b.role for b in r.provenance]
        last = max(i for i, role in enumerate(order) if role == "UNDERLAY")
        return order[last + 1 : order.index("SOURCE")]

    # The last underlay run is on one island and the first row on the other.
    assert controls(trim_disconnected=True) == ["TRIM", "JUMP"]
    assert controls(trim_disconnected=False) == ["JUMP"]


def test_underlay_never_blocks_an_export_that_worked() -> None:
    # A short stitch at a sharp tip reaches two DST positions only from the top start.
    obj = fill(box().model_copy(update={"exterior": ring((0, 0), (10, -0.63), (3.72, 3.1))}))
    settings = obj.parameters.model_copy(update={"row_spacing_mm": 0.4, "angle_deg": 45.0})
    before = build_example(design(obj.model_copy(update={"parameters": settings})))
    assert encode(before).data
    view = put(before, EDGE, FILL)
    assert view.plan.initial_position == before.plan.initial_position
    assert encode(view).data


def test_two_objects_keep_their_own_underlay() -> None:
    a = with_layers(fill(), EDGE)
    b = with_layers(fill(box(x=30), key="other", thread="B"), FILL)
    view = build_example(design(a, b, run(key="after", x=60, end=62)))
    order = [(x["role"], x["source"]["object_id"]) for x in view.provenance]
    sewn = [x for x in order if x[0] in ("SOURCE", "UNDERLAY")]
    firsts = list(dict.fromkeys(sewn))
    assert firsts == [
        ("UNDERLAY", "fill"),
        ("SOURCE", "fill"),
        ("UNDERLAY", "other"),
        ("SOURCE", "other"),
        ("SOURCE", "after"),
    ]


def test_moved_or_damaged_underlay_is_caught() -> None:
    obj = with_layers(fill(holed()), EDGE, FILL)
    d = design(obj)
    (result,) = generated(obj)
    r = sequence(d, [result])
    block = next(b for b in r.provenance if b.role == "UNDERLAY")
    commands = list(r.plan.commands)
    target = commands[block.start].target
    commands[block.start] = Stitch(target=pt(target.x + 0.01, target.y))
    changed = r.plan.model_copy(update={"commands": tuple(commands)})
    assert replay(changed, d, [result]).diagnostics[-1].code == "SOURCE_MISMATCH"
    runs = result.underlay
    for bad in (
        list(runs),
        (replace(runs[0], region_id=1), *runs[1:]),
        (replace(runs[0], commands=()), *runs[1:]),
        # Across the hole, outside the region it claims.
        (replace(runs[0], initial_position=pt(5, 5), commands=(Stitch(target=pt(15, 5)),)),),
    ):
        broken = sequence(d, [replace(result, underlay=bad)])
        assert broken.plan is None and broken.diagnostics[-1].severity == "ERROR"


def test_command_limit_fails_and_keeps_the_last_plan(monkeypatch: pytest.MonkeyPatch) -> None:
    before = build_example(reference(True))
    expected = before.model_dump_json()
    # Room for the top rows, but not for the underlay as well.
    monkeypatch.setattr(plan_review, "MAX_COMMANDS", len(before.plan.commands) + 10)
    assert regenerate(before.edit_source) == before
    with pytest.raises(ValueError, match="Choose a plan with up to"):
        put(before, EDGE, FILL)
    assert before.model_dump_json() == expected


def test_transport_keeps_the_last_plan(tmp_path: Path) -> None:
    token = secrets.token_urlsafe()
    config = Settings.from_environment(token).model_copy(update={"database": tmp_path / "db"})
    with TestClient(create_app(config)) as client:
        client.headers.update({"Authorization": f"Bearer {token}"})
        url = "/api/v1/preview/"
        d: EmbroideryDesign = reference(True)
        body = edit(d, d.layers[0].objects[0].id, underlay=[EDGE, FILL]).model_dump(
            mode="json", exclude_unset=True
        )
        good = client.post(url + "properties", json=body)
        assert good.status_code == 200
        for layer in ({**FILL, "spacing_mm": 0}, {**FILL, "stitch_length_mm": 5}):
            body["properties"] = {"underlay": [layer]}
            assert client.post(url + "properties", json=body).status_code == 422
        saved = client.post(url + "serialize", content=good.content).content
        assert client.post(url + "workspace", content=saved).content == good.content
        view = PlanSnapshot.model_validate_json(good.content)
        dst = client.post(url + "dst", content=good.content).content
        assert dst.endswith(encode(view).data)


def test_sewout_script_places_four_outlined_fills(tmp_path: Path) -> None:
    d = fill_sample()
    fills, outlines = (x.objects for x in d.layers)
    assert [o.name for o in fills] == list(FILL_CHOICES)
    corners = [o.geometry.exterior.points[0] for o in fills]
    # Y points up, so the first row is the upper one.
    assert [(c.x, c.y) for c in corners] == [(0, 26), (26, 26), (0, 0), (26, 0)]
    assert [o.geometry for o in outlines] == [o.geometry.exterior for o in fills]
    report = write_fills(tmp_path, d)
    sewn = [c["underlay_stitches"] for c in report["fills_in_sewing_order"]]
    assert sewn[0] == 0 and min(sewn[1:]) > 0 and report["warnings"] == []
    view = open_workspace((tmp_path / "fill-underlay-sewout.stitchos").read_bytes())
    path = tmp_path / "fill-underlay-sewout.dst"
    result = encode(view)
    check_saved(path, view, result)
    assert report["operator_checks"] == list(result.report.warnings)
    # Travel between the fills can look like a trim to the machine.
    assert any("unintended cut" in check for check in report["operator_checks"])
    assert view.plan.statistics.color_changes == 1
    # A changed setting reaches the files.
    assert write_fills(tmp_path, fill_sample(spacing=2)) != report
