import json
from pathlib import Path

import pyembroidery as pe
import pytest

from app.domain.design import EmbroideryDesign
from app.domain.plan import ColorChange, Stitch
from app.domain.threads import ThreadColor
from app.engines.dst import encode
from app.engines.plan_review import EditSource, PlanSnapshot
from app.preview import build_example, regenerate
from app.threads import ThreadEdit, edit_threads
from tests.stitch_sequence import design, layer, run


def edit(d: EmbroideryDesign, action: str, key: str | None, **fields: object) -> ThreadEdit:
    return ThreadEdit.model_validate_json(
        json.dumps(
            {
                "source": {
                    "profile": "workspace-v1",
                    "design": d.model_dump(mode="json", exclude_none=True),
                },
                "revision": d.revision,
                "active_id": "A",
                "thread_action": action,
                "thread_id": key,
                **fields,
            }
        )
    )


def details(color: str) -> dict:
    return {
        "name": "أزرق",
        "color": ThreadColor.from_hex(color).model_dump(),
        "manufacturer": "Échantillon",
        "catalog_number": "005",
    }


def test_identical_colors_real_order_sheet_and_classic_dst(tmp_path: Path) -> None:
    def check(v: PlanSnapshot, ids: list[str], positions: list[int]) -> bytes:
        commands = v.plan.commands
        assert [
            v.plan.initial_thread_id,
            *(c.thread_id for c in commands if isinstance(c, ColorChange)),
        ] == ids
        assert v.plan.statistics.color_changes == len(positions)
        assert all(p["role"] not in ("TIE_IN", "TIE_OFF") for p in v.provenance)
        assert [c.target.x for c in commands if isinstance(c, Stitch)] == [2, 4, 12, 14, 22, 24]
        output = encode(v)
        assert list(output.report.thread_ids) == ids
        sheet = output.sheet.encode("utf-8").decode("utf-8").splitlines()[2:]
        assert [line.split(" | ")[0] for line in sheet] == [
            f"{i}. {t}" for i, t in enumerate(ids, 1)
        ]
        path = tmp_path / f"{v.revision}.dst"
        path.write_bytes(output.data)
        stitches = []
        changes = []
        for x, y, cmd in pe.read_dst(str(path)).stitches:
            if cmd == pe.STITCH:
                stitches.append((x, y))
            elif cmd == pe.COLOR_CHANGE:
                changes.append(len(stitches))
        assert stitches == [(x, 0) for x in (20, 40, 120, 140, 220, 240)]
        assert changes == positions
        return output.data

    d = design().revised(
        layers=(
            layer("one", run("a", 0, 4), run("b", 10, 14, thread="B")),
            layer("two", run("c", 20, 24)),
        )
    )
    d = edit_threads(edit(d, "edit", "A", details=details("#0011FF")))
    before = build_example(d)
    data = check(before, ["A", "B", "A"], [2, 4])
    assert encode(before).sheet.count("#0011FF") == 3
    recolored = regenerate(edit(d, "edit", "A", details=details("#AA2244")))
    assert recolored.plan.commands == before.plan.commands
    assert check(recolored, ["A", "B", "A"], [2, 4]) == data
    assert encode(recolored).sheet.count("أزرق | #AA2244 | Échantillon | 005") == 2
    assert recolored.palette.threads[0].color.hex == "#AA2244"
    assigned = regenerate(edit(d, "assign", "A", object_ids=["b", "a"]))
    check(assigned, ["A"], [])
    first, second = assigned.edit_source.design.layers
    assert second == d.layers[1] and first.id == "one"
    assert first.objects == tuple(
        o.model_copy(update={"thread_id": "A"}) for o in d.layers[0].objects
    )
    assert assigned.palette == d.palette


def test_blank_create_duplicate_isolation_and_deletion() -> None:
    d = design()
    created = regenerate(edit(d, "create", None, details=details("#0011FF")))
    assert isinstance(created, EditSource)
    d = created.design
    original = d.palette.threads[-1]
    d = edit_threads(edit(d, "duplicate", original.id))
    copy = d.palette.threads[-1]
    assert copy.id != original.id and copy.color == original.color
    assert copy.catalog_number == original.catalog_number
    d = edit_threads(
        edit(
            d,
            "edit",
            copy.id,
            details={"name": "Copy", "color": {"red": 1, "green": 0, "blue": 0}},
        )
    )
    assert d.palette.threads[-2] == original and d.palette.threads[-1].catalog_number == "005"
    assert edit_threads(edit(d, "delete", copy.id)) == created.design.model_copy(
        update={"revision": d.revision + 1}
    )
    with pytest.raises(ValueError, match="drawing thread"):
        edit_threads(edit(d, "delete", "A"))
    assert edit_threads(edit(d, "delete", "B")).palette.threads[0].id == "A"


@pytest.mark.parametrize("parent", [True, False])
def test_protected_references_and_fork(parent: bool) -> None:
    locked = layer(
        "locked", run("protected").model_copy(update={"locked": not parent})
    ).model_copy(update={"locked": parent})
    hidden = layer("hidden", run("hidden", thread="B"), run("excluded")).model_copy(
        update={"visible": False}
    )
    d = design().revised(layers=(layer("base", run()), locked, hidden))
    with pytest.raises(ValueError, match="Referenced"):
        edit_threads(edit(d, "delete", "B"))
    with pytest.raises(ValueError, match="Locked"):
        edit_threads(edit(d, "edit", "A", details=details("#003300")))
    for key in ("protected", "excluded"):
        with pytest.raises(ValueError, match="unlocked"):
            edit_threads(edit(d, "assign", "B", object_ids=["run", key]))
    fork = regenerate(edit(d, "fork", "A", details=details("#003300"))).edit_source.design
    assert fork.layers[1:] == d.layers[1:] and fork.palette.threads[:2] == d.palette.threads
    assert fork.layers[0].objects[0].thread_id == fork.palette.threads[-1].id
    assert fork.palette.threads[-1].color.hex == "#003300"


def test_invalid_stale_and_unchanged() -> None:
    d = design(run())
    for channel in (-1, 256, True, 0.5, "0"):
        with pytest.raises(ValueError):
            edit(
                d,
                "create",
                None,
                details={"name": "Test", "color": {"red": channel, "green": 0, "blue": 1}},
            )
    assert regenerate(edit(d, "assign", "A", object_ids=["run"])) is None
    assert (
        regenerate(
            edit(
                d,
                "edit",
                "A",
                details={"name": "A", "color": d.palette.threads[0].color.model_dump()},
            )
        )
        is None
    )
    with pytest.raises(ValueError, match="Stale"):
        edit_threads(edit(d, "duplicate", "A", revision=1))
    for ids in ([], ["run", "run"], ["run", "missing"]):
        with pytest.raises(ValueError):
            edit_threads(edit(d, "assign", "B", object_ids=ids))
    assert d.layers[0].objects[0].thread_id == "A"
