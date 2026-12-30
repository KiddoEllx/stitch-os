import json

import pytest

from app.domain.geometry import CubicBezierSegment, LineSegment, SatinColumn, VectorPath
from app.engines.dst import encode
from app.engines.plan_review import EditSource, PlanSnapshot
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
    doc["stitch_plan"]["commands"][0]["target"]["x"] += 0.1
    with pytest.raises(ValueError, match="does not match"):
        open_workspace(json.dumps(doc).encode())
    doc["stitch_plan"] = None
    with pytest.raises(ValueError, match="does not match"):
        open_workspace(json.dumps(doc).encode())
    with pytest.raises(ValueError, match="read-only"):
        save(example("line").model_copy(update={"edit_source": None}))
