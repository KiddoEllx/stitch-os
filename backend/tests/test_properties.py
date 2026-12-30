import json
from pathlib import Path

import pyembroidery as pe
import pytest

from app.domain.design import EmbroideryDesign
from app.domain.geometry import Polyline
from app.domain.plan import Stitch
from app.engines.dst import encode
from app.engines.plan_review import EditSource, PlanSnapshot
from app.preview import build_example, example, reference, regenerate
from app.properties import PropertyEdit, edit_properties
from tests.satin_stitch import curved, params, straight
from tests.stitch_sequence import design, fill, layer, run, satin
from tests.tatami_fill import box, pt


def edit(d: EmbroideryDesign, *ids: str, copy: bool = False, **patch: object) -> PropertyEdit:
    request = dict(
        source=EditSource(profile="workspace-v1", design=d).model_dump(
            mode="json", exclude_none=True
        ),
        revision=d.revision,
        object_ids=ids,
        properties=patch,
        create_tatami=copy,
    )
    return PropertyEdit.model_validate_json(json.dumps(request))


def verify(tmp_path: Path, view: PlanSnapshot, count: int) -> EmbroideryDesign:
    assert view.plan.statistics.stitches == count
    assert all(p["role"] not in ("TIE_IN", "TIE_OFF") for p in view.provenance)
    origin = view.plan.initial_position
    path = tmp_path / f"{view.revision}.dst"
    path.write_bytes(encode(view).data)
    decoded = pe.read_dst(str(path), settings={"trim_at": None, "clipping": False}).stitches
    positions = [(x, -y) for x, y, k in decoded if k == pe.STITCH]
    assert len(positions) == count
    assert positions == [
        (round(10 * (c.target.x - origin.x)), round(10 * (c.target.y - origin.y)))
        for c in view.plan.commands
        if isinstance(c, Stitch)
    ]
    return view.edit_source.design


def test_running_to_triple(tmp_path: Path) -> None:
    d = verify(tmp_path, example("line"), 8)
    d = verify(tmp_path, regenerate(edit(d, "line", stitch_length_mm=2)), 10)
    d = verify(tmp_path, regenerate(edit(d, "line", stitch_type="TRIPLE_RUNNING")), 30)
    assert d.layers[0].objects[0].parameters.repeat_count == 3
    d = verify(tmp_path, regenerate(edit(d, "line", stitch_type="RUNNING")), 10)
    assert d.revision == 4


def test_centered_tatami_and_stagger(tmp_path: Path) -> None:
    d = verify(tmp_path, build_example(reference(False)), 50)
    d = verify(tmp_path, regenerate(edit(d, "tatami", angle_deg=90)), 60)
    stagger = {"offset_fraction": 0.5, "cycle_rows": 2}
    d = reference()
    v = regenerate(
        edit(d, "tatami", stagger=stagger, row_spacing_mm=0.8, pull_compensation_mm=0.1)
    )
    obj = v.edit_source.design.layers[0].objects[0]
    assert obj.geometry == d.layers[0].objects[0].geometry and obj.geometry.holes
    assert obj.parameters.stagger.cycle_rows == 2
    assert obj.parameters.row_spacing_mm == 0.8
    assert regenerate(edit(v.edit_source.design, "tatami", stagger=None)).plan


def test_satin_spacing_split_and_guides(tmp_path: Path) -> None:
    obj = satin().model_copy(update={"source_geometry": straight(), "parameters": params()})
    d = verify(tmp_path, build_example(design(obj)), 50)
    d = verify(tmp_path, regenerate(edit(d, "satin", same_side_spacing_mm=1.6)), 25)
    assert d.layers[0].objects[0].parameters.spacing_mm == 0.8
    obj = obj.model_copy(update={"source_geometry": curved()})
    v = regenerate(
        edit(
            design(obj),
            "satin",
            split={"maximum_piece_length_mm": 2},
            maximum_stitch_length_mm=3,
            pull_compensation_mm=0.2,
        )
    )
    updated = v.edit_source.design.layers[0].objects[0]
    assert updated.geometry == obj.geometry
    assert updated.parameters.underlay == obj.parameters.underlay
    assert updated.parameters.split.maximum_piece_length_mm == 2
    assert regenerate(
        edit(v.edit_source.design, "satin", split=None, maximum_stitch_length_mm=10)
    )


def test_fill_copy_order_and_simple_outline() -> None:
    outline = run("edge", thread="B").model_copy(update={"source_geometry": box().exterior})
    d = design().revised(
        layers=(layer("first", run()), layer("second", run("a"), outline, run("b")))
    )
    assert build_example(d).outlines[2].target.can_fill
    after = regenerate(edit(d, "edge", copy=True)).edit_source.design
    assert after.layers[0] == d.layers[0]
    a, region, edge, b = after.layers[1].objects
    assert (a, edge, b) == d.layers[1].objects
    assert region.thread_id == edge.thread_id and region.geometry.exterior == edge.geometry
    assert region.id != edge.id and region.stitch_type == "TATAMI_FILL"
    bow = Polyline(points=(pt(0), pt(2, 2), pt(2), pt(0, 2)), closed=True)
    for obj in (run(), fill(), satin(), outline.model_copy(update={"source_geometry": bow})):
        with pytest.raises(ValueError, match="simple closed"):
            regenerate(edit(design(obj), obj.id, copy=True))


def test_sparse_mixed_preserves_endpoints_and_repeats() -> None:
    a = run().model_copy(update={"entry": pt(-2), "exit": pt(0)})
    b = run("b", triple=True)
    b = b.model_copy(update={"parameters": b.parameters.model_copy(update={"repeat_count": 5})})
    d = design(a, b, fill())
    v = regenerate(edit(d, "b", "fill", "run", stitch_length_mm=1.5))
    first, second, third = v.edit_source.design.layers[0].objects
    assert first.entry == a.entry and first.exit == a.exit
    assert second.parameters.repeat_count == 5
    assert third.parameters.row_spacing_mm == d.layers[0].objects[2].parameters.row_spacing_mm
    assert all(o.parameters.stitch_length_mm == 1.5 for o in (first, second, third))
    with pytest.raises(ValueError):
        regenerate(edit(d, "run", "fill", angle_deg=45))


def test_noop_stale_invalid_and_generation_failure_preserve_export() -> None:
    d = design(satin(), run(), fill())
    v = build_example(d)
    data = encode(v).data
    assert regenerate(edit(d, "run", stitch_length_mm=2)) is None
    assert regenerate(edit(d, "fill", stagger=None)) is None
    with pytest.raises(ValueError, match="Stale"):
        regenerate(edit(d, "run").model_copy(update={"revision": 1}))
    for key, patch in [
        ("run", {"stitch_length_mm": 0}),
        ("run", {"stitch_length_mm": None}),
        ("fill", {"angle_deg": 360}),
        ("fill", {"stitch_length_mm": 4.1}),
        ("fill", {"row_spacing_mm": -1}),
        ("satin", {"maximum_stitch_length_mm": 1}),
        ("satin", {"split": None}),
        ("missing", {}),
    ]:
        with pytest.raises(ValueError):
            regenerate(edit(d, key, **patch))
    assert encode(build_example(d)).data == data and d.revision == 7


@pytest.mark.parametrize("flags", [{"locked": True}, {"visible": False}])
def test_locked_or_hidden_rejects_whole_selection(flags: dict[str, bool]) -> None:
    for blocked in (
        layer("two", run("b")).model_copy(update=flags),
        layer("two", run("b").model_copy(update=flags)),
    ):
        d = design().revised(layers=(layer("one", run()), blocked))
        with pytest.raises(ValueError, match="unlocked"):
            edit_properties(edit(d, "run", "b", stitch_length_mm=3))
        assert d.layers[0].objects[0].parameters.stitch_length_mm == 2
