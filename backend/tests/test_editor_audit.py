"""Durable edge cases reused by the Windows editor audit."""

import json

import pytest
from shapely import LineString, box

from app.engines.plan_review import PlanSnapshot
from app.preview import build_example, example
from app.workspace import MAX_WORKSPACE, open_workspace, serialize_workspace
from tests.tatami_fill import box as rectangle
from tests.test_workspace import mixed, save


def boundary(delta: int) -> bytes:
    # Keep the complete plan. Change only a legitimate UTF-8 source metadata value.
    doc = json.loads(save(example("line")))
    doc["source"]["design"]["metadata"] = {"note": "تطريز"}
    data = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode()
    padding = MAX_WORKSPACE + delta - len(data)
    return data.replace("تطريز".encode(), "تطريز".encode() + b"a" * padding)


@pytest.mark.parametrize("delta", [-1, 0, 1])
def test_workspace_byte_boundary(delta: int) -> None:
    data = boundary(delta)
    assert len(data) == MAX_WORKSPACE + delta
    if delta > 0:
        with pytest.raises(ValueError, match="16 MiB"):
            open_workspace(data)
        view = open_workspace(boundary(0))
        snapshot = view.model_dump_json(exclude_none=True).encode()
        with pytest.raises(ValueError, match="16 MiB"):
            serialize_workspace(snapshot.replace("تطريز".encode(), "تطريزa".encode()))
    else:
        assert save(open_workspace(data)) == data


def separated() -> PlanSnapshot:
    # Put the opening away from the Satin and manual path, so every stitch can be checked.
    base = mixed().edit_source.design
    front, fill, hidden, last = base.layers
    geometry = rectangle(30, 0, holes=(rectangle(38, 3, 4, 4).exterior,))
    obj = fill.objects[0].model_copy(update={"source_geometry": geometry})
    fill = fill.model_copy(update={"objects": (obj,)})
    return build_example(base.revised(layers=(last, front, fill, hidden)))


def test_mixed_reordered_opening() -> None:
    view = separated()
    loaded = open_workspace(save(view))
    assert loaded == view
    design = loaded.edit_source.design
    assert [layer.id for layer in design.layers] == ["last", "one", "fill", "hidden"]
    assert not design.layers[-1].visible and design.layers[-1].locked
    a, b = design.palette.threads
    assert a.color == b.color and a.id != b.id
    manual, satin = design.layers[1].objects
    assert manual.geometry.positions[1] == manual.geometry.positions[-1]
    assert len(satin.geometry.guides) == 3
    assert design.layers[2].objects[0].parameters.angle_deg == 90
    point = loaded.plan.initial_position
    opening = box(38, 3, 42, 7)
    for command in loaded.plan.commands:
        if command.kind == "STITCH":
            end = command.target
            segment = LineString([(point.x, point.y), (end.x, end.y)])
            assert segment.relate_pattern(opening, "F**F*****")
        if command.kind in ("STITCH", "JUMP"):
            point = command.target
