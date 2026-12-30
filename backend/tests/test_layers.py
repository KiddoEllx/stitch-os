from pathlib import Path

import pyembroidery as pe
import pytest

from app.domain.design import EmbroideryDesign
from app.domain.plan import Stitch
from app.engines.dst import encode
from app.engines.plan_review import EditSource, PlanSnapshot
from app.layers import LayerEdit, edit_layers
from app.preview import build_example, regenerate
from app.transforms import Transform, transformed
from tests.stitch_sequence import design, layer, run
from tests.tatami_fill import pt


def lines() -> EmbroideryDesign:
    return design().revised(
        layers=(
            layer("first", run("a1", 0, 4)),
            layer("second", run("b", 10, 14, thread="B")),
            layer("third", run("a2", 20, 24)),
        )
    )


def edit(d: EmbroideryDesign, action: str, **changes: object) -> LayerEdit:
    return LayerEdit(
        source=EditSource(profile="workspace-v1", design=d),
        revision=d.revision,
        action=action,
        **changes,
    )


def test_order_visibility_and_locks_through_independent_reader(tmp_path: Path) -> None:
    def verify(view: PlanSnapshot, starts: list[int], changes: int) -> EmbroideryDesign:
        assert isinstance(view, PlanSnapshot)
        targets = [x + step for x in starts for step in (2, 4)]
        assert [c.target for c in view.plan.commands if isinstance(c, Stitch)] == [
            pt(x) for x in targets
        ]
        assert view.plan.statistics.color_changes == changes
        assert all(p["role"] not in ("TIE_IN", "TIE_OFF") for p in view.provenance)
        path = tmp_path / f"{view.revision}.dst"
        path.write_bytes(encode(view).data)
        decoded = pe.read_dst(str(path)).stitches
        assert sum(k == pe.COLOR_CHANGE for _, _, k in decoded) == changes
        assert [(x, y) for x, y, k in decoded if k == pe.STITCH] == [
            (x * 10, 0) for x in targets
        ]
        return view.edit_source.design

    d = verify(build_example(lines()), [0, 10, 20], 2)
    d = verify(
        regenerate(edit(d, "move", layer_id="third", before_id="second")), [0, 20, 10], 1
    )
    d = verify(regenerate(edit(d, "visibility", layer_id="second")), [0, 20], 0)
    d = verify(regenerate(edit(d, "lock", object_ids=["a1"])), [0, 20], 0)
    d = verify(regenerate(edit(d, "lock", layer_id="first")), [0, 20], 0)
    d = verify(regenerate(edit(d, "lock", layer_id="first")), [0, 20], 0)
    assert d.layers[0].objects[0].locked


def test_empty_recovery_and_independent_copies() -> None:
    d = design(run())
    hidden = regenerate(edit(d, "visibility", object_ids=["run"]))
    assert isinstance(hidden, EditSource)
    restored = regenerate(edit(hidden.design, "visibility", object_ids=["run"]))
    assert restored.plan.commands == build_example(d).plan.commands
    copy = edit_layers(edit(d, "duplicate", layer_id="one"))
    original, duplicate = copy.layers
    a, b = original.objects[0], duplicate.objects[0]
    assert original.id != duplicate.id and a.id != b.id
    assert a.geometry == b.geometry and a.geometry is not b.geometry
    assert a.parameters == b.parameters and a.thread_id == b.thread_id
    changed = transformed(
        Transform(
            source=EditSource(profile="workspace-v1", design=copy),
            revision=copy.revision,
            object_ids=[b.id],
            matrix=(1, 0, 0, 1, 4, 0),
        )
    )
    assert changed.layers[0] == original and changed.layers[1].objects[0].geometry != a.geometry
    deleted = regenerate(edit(d, "delete", layer_id="one"))
    assert isinstance(deleted, EditSource) and len(deleted.design.layers) == 1
    empty = deleted.design.layers[0]
    assert empty.visible and not empty.locked and not empty.objects
    created = edit_layers(edit(deleted.design, "create", name="Next"))
    assert created.layers[-1].name == "Next"


def test_multi_move_in_source_order_and_atomic_lock_guards() -> None:
    d = lines()
    moved = edit_layers(
        edit(d, "move", object_ids=["a2", "a1"], destination_id="second", before_id="b")
    )
    assert [o.id for o in moved.layers[1].objects] == ["a1", "a2", "b"]
    renamed = edit_layers(edit(moved, "rename", object_ids=["b"], name="Band"))
    copied = edit_layers(edit(renamed, "duplicate", object_ids=["b"]))
    assert copied.layers[1].objects[-1].name == "Band copy"
    assert copied.layers[1].objects[-1].id != "b"
    locked = edit_layers(edit(d, "lock", layer_id="third"))
    for action in ("delete", "lock", "visibility", "duplicate", "move", "rename"):
        extras = (
            {"name": "changed"}
            if action == "rename"
            else {"destination_id": "first"}
            if action == "move"
            else {}
        )
        with pytest.raises(ValueError, match="Unlock"):
            edit_layers(edit(locked, action, object_ids=["a2"], **extras))
    for action in ("delete", "duplicate", "move"):
        extras = {"destination_id": "first"} if action == "move" else {}
        with pytest.raises(ValueError, match="Unlock"):
            edit_layers(edit(locked, action, object_ids=["a1", "a2"], **extras))
        child = edit_layers(edit(d, "lock", object_ids=["a1"]))
        with pytest.raises(ValueError, match="Unlock"):
            edit_layers(edit(child, action, layer_id="first"))
    with pytest.raises(ValueError, match="destination"):
        edit_layers(edit(locked, "move", object_ids=["a1"], destination_id="third"))
    with pytest.raises(ValueError, match="Stale"):
        regenerate(edit(d, "delete", layer_id="first").model_copy(update={"revision": 0}))
    assert d == lines()
