from pathlib import Path

import pyembroidery as pe
import pytest
from pydantic import ValidationError

from app.domain.design import EmbroideryDesign
from app.domain.geometry import (
    CubicBezierSegment,
    LineSegment,
    ManualStitchPath,
    SatinColumn,
    VectorPath,
)
from app.domain.parameters import Stagger
from app.domain.plan import Stitch
from app.engines.dst import encode
from app.engines.plan_review import EditSource, PlanSnapshot
from app.preview import build_example, reference, regenerate
from app.properties import PropertyEdit, PropertyPatch
from app.transforms import DrawingTarget, PathEdit
from tests.stitch_sequence import design, run
from tests.tatami_fill import pt

target = DrawingTarget(layer_id="one", thread_id="B")
manual = ManualStitchPath(positions=(pt(0), pt(3), pt(3, 4), pt(3)))


def change(
    base: EmbroideryDesign, path: object, key: str | DrawingTarget = target
) -> PlanSnapshot | None:
    return regenerate(
        PathEdit(
            source=EditSource(profile="workspace-v1", design=base),
            revision=base.revision,
            target=key,
            path=path,
        )
    )


def test_manual_order_and_restoration(tmp_path: Path) -> None:
    view = change(design(), manual)
    assert view.plan.initial_position == pt(0)
    assert [c.target for c in view.plan.commands if isinstance(c, Stitch)] == list(
        manual.positions[1:]
    )
    assert view.plan.statistics.stitches == 3
    assert not any(r["role"].startswith("TIE") for r in view.provenance)
    f = tmp_path / "return.dst"
    f.write_bytes(encode(view).data)
    assert [(x, -y) for x, y, k in pe.read_dst(str(f)).stitches if k == pe.STITCH] == [
        (30, 0),
        (30, 40),
        (30, 0),
    ]
    obj = view.edit_source.design.layers[0].objects[0]
    assert obj.thread_id == "B" and obj.stitch_type == "MANUAL" and obj.source_geometry is None
    moved = change(view.edit_source.design, ManualStitchPath(positions=(pt(0), pt(4))), obj.id)
    assert moved.plan.statistics.stitches == 1
    assert encode(regenerate(view.edit_source)).data == f.read_bytes()
    assert change(view.edit_source.design, manual, obj.id) is None
    both = change(design(run()), manual)
    assert both.plan.statistics.stitches == 4
    assert both.plan.statistics.color_changes == 1


def test_manual_errors_and_export_boundaries() -> None:
    for points in [(pt(0),), (pt(0), pt(0))]:
        with pytest.raises(ValueError, match="Sequence failed"):
            change(design(), ManualStitchPath(positions=points))
    with pytest.raises(ValidationError):
        change(design(), {"positions": [pt(0), {"x": float("inf"), "y": 0}]})
    for x in [0.01, 13]:
        view = change(design(), ManualStitchPath(positions=(pt(0), pt(x))))
        assert view.plan.statistics.stitches == 1
        with pytest.raises(ValueError, match="STITCH"):
            encode(view)
    locked = design(run().model_copy(update={"locked": True}))
    with pytest.raises(ValueError, match="unlocked"):
        change(locked, manual, "run")


@pytest.mark.parametrize("bend", [0, 2])
def test_column_with_rungs_and_traversal(bend: int) -> None:
    def rail(y: float) -> VectorPath:
        s = CubicBezierSegment(
            start=pt(0, y), control1=pt(5, y + bend), control2=pt(15, y + bend), end=pt(20, y)
        )
        return VectorPath(segments=(s,), closed=False)

    first = pt(10, 0.75 * bend)
    last = pt(10, 4 + 0.75 * bend)
    column = SatinColumn(
        left_rail=rail(0), right_rail=rail(4), guides=(LineSegment(start=first, end=last),)
    )
    view = change(design(), column)
    assert view.plan.initial_position == pt(0)
    obj = view.edit_source.design.layers[0].objects[0]
    assert obj.stitch_type == "SATIN" and obj.geometry == column
    assert change(view.edit_source.design, "reverse", obj.id).plan.initial_position == pt(20)
    assert change(view.edit_source.design, "swap", obj.id).plan.initial_position == pt(0, 4)
    updated = change(view.edit_source.design, column.model_copy(update={"guides": ()}), obj.id)
    assert updated.edit_source.design.layers[0].objects[0].parameters == obj.parameters


def test_nearly_aligned_curve_breaks_preserve_the_rung() -> None:
    def rail(y: float) -> VectorPath:
        return VectorPath(
            segments=(
                CubicBezierSegment(
                    start=pt(0, y), control1=pt(5, y + 2), control2=pt(15, y + 2), end=pt(20, y)
                ),
            ),
            closed=False,
        )

    rung = LineSegment(start=pt(5, 1.18), end=pt(5 + 6e-10, 5.18))
    column = SatinColumn(left_rail=rail(0), right_rail=rail(4), guides=(rung,))
    view = change(design(), column)
    assert view.edit_source.design.layers[0].objects[0].geometry == column


def test_crossing_rungs_rejected() -> None:
    def rail(y: float) -> VectorPath:
        return VectorPath(segments=(LineSegment(start=pt(0, y), end=pt(20, y)),), closed=False)

    crossed = SatinColumn(
        left_rail=rail(0),
        right_rail=rail(4),
        guides=(
            LineSegment(start=pt(5), end=pt(15, 4)),
            LineSegment(start=pt(15), end=pt(5, 4)),
        ),
    )
    with pytest.raises(ValueError, match="intersections"):
        change(design(), crossed)


def test_open_reversal_seam_and_tatami_hole() -> None:
    reversed_view = change(design(run()), "reverse", "run")
    assert reversed_view.plan.initial_position == pt(0)
    assert reversed_view.plan.commands[0].target == pt(-2)
    area = reference().layers[0].objects[0].geometry
    closed = run().model_copy(update={"source_geometry": area.exterior})
    seam = change(design(closed), pt(20, 10), "run")
    assert seam.plan.initial_position == pt(20, 10)
    assert seam.plan.commands[-2].target == pt(20, 10)
    original = build_example(reference())
    stagger = Stagger(offset_fraction=0.5, cycle_rows=2)
    base = regenerate(
        PropertyEdit(
            source=original.edit_source,
            revision=1,
            object_ids=("tatami",),
            properties=PropertyPatch(stagger=stagger, angle_deg=0),
        )
    )
    rotated = regenerate(
        PropertyEdit(
            source=base.edit_source,
            revision=2,
            object_ids=("tatami",),
            properties=PropertyPatch(angle_deg=90),
        )
    )
    obj = rotated.edit_source.design.layers[0].objects[0]
    assert obj.geometry == area and len(area.holes) == 1
    assert obj.parameters.stagger == stagger and obj.parameters.angle_deg == 90
    assert rotated.plan.initial_position.x == rotated.plan.commands[0].target.x
