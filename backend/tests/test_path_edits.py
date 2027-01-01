import secrets
from itertools import pairwise
from pathlib import Path

import pyembroidery as pe
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.domain.design import EmbroideryDesign
from app.domain.geometry import CubicBezierSegment, LineSegment, Point2D, VectorPath
from app.domain.plan import Stitch
from app.engines.dst import encode
from app.engines.plan_review import EditSource, PlanSnapshot
from app.main import create_app
from app.preview import regenerate
from app.transforms import NewRunning, PathEdit
from tests.stitch_sequence import design, run, satin
from tests.tatami_fill import pt


def edit(base: EmbroideryDesign, target: str | NewRunning) -> PathEdit:
    return PathEdit(
        source=EditSource(profile="workspace-v1", design=base),
        revision=base.revision,
        target=target,
        path=VectorPath(closed=False, segments=(LineSegment(start=pt(0), end=pt(20)),)),
    )


def test_draw_running_via_preview(tmp_path: Path) -> None:
    token = secrets.token_urlsafe()
    settings = Settings.from_environment(token).model_copy(update={"database": tmp_path / "db"})
    base = design().model_copy(update={"revision": 0})
    target = NewRunning(layer_id="one", thread_id="B", stitch_length_mm=2.5)
    change = edit(base, target)
    with TestClient(create_app(settings)) as client:
        url = "/api/v1/preview/path"
        data = change.model_dump(mode="json")
        assert client.post(url, json=data).status_code == 401
        client.headers.update({"Authorization": f"Bearer {token}"})
        for invalid in [
            {"revision": 2},
            {"path": {"kind": "vector_path", "closed": False, "segments": []}},
            {"target": {**data["target"], "thread_id": "missing"}},
            {"target": {**data["target"], "stitch_length_mm": 0}},
        ]:
            assert client.post(url, json={**data, **invalid}).status_code == 422
        view = PlanSnapshot.model_validate_json(client.post(url, json=data).content)
    assert view.revision == view.plan.source_revision == 1
    assert not base.layers[0].objects
    obj = view.edit_source.design.layers[0].objects[0]
    assert obj.thread_id == "B" and obj.geometry == change.path
    assert obj.parameters.stitch_length_mm == 2.5
    assert view.plan.statistics.stitches == 8
    assert not any(p["role"] in ("TIE_IN", "TIE_OFF") for p in view.provenance)
    output = tmp_path / "drawn.dst"
    output.write_bytes(encode(view).data)
    assert [
        (x, y) for x, y, kind in pe.read_dst(str(output)).stitches if kind == pe.STITCH
    ] == [(25 * i, 0) for i in range(1, 9)]
    appended = regenerate(edit(view.edit_source.design, target))
    assert [o.id for o in appended.edit_source.design.layers[0].objects] == ["path-1", "path-2"]


def test_rectangle_corners_in_plan_and_independent_dst(tmp_path: Path) -> None:
    base = design().model_copy(update={"revision": 0})
    target = NewRunning(layer_id="one", thread_id="A", stitch_length_mm=2.5)
    corners = [pt(0), pt(40), pt(40, 30), pt(0, 30), pt(0)]
    path = VectorPath(
        closed=True,
        segments=tuple(LineSegment(start=a, end=b) for a, b in pairwise(corners)),
    )
    view = regenerate(edit(base, target).model_copy(update={"path": path}))
    expected = (
        [(i * 25, 0) for i in range(1, 17)]
        + [(400, i * 25) for i in range(1, 13)]
        + [(i * 25, 300) for i in reversed(range(16))]
        + [(0, i * 25) for i in reversed(range(12))]
    )
    assert view.plan.initial_position == pt(0)
    assert view.plan.statistics.stitches == 56
    assert not any(p["role"] in ("TIE_IN", "TIE_OFF") for p in view.provenance)
    assert [s.target for s in view.plan.commands if isinstance(s, Stitch)] == [
        pt(x / 10, y / 10) for x, y in expected
    ]
    output = tmp_path / "rectangle.dst"
    output.write_bytes(encode(view).data)
    # DST uses tenths of a millimeter and the reader reports screen-space Y.
    assert [
        (x, -y) for x, y, kind in pe.read_dst(str(output)).stitches if kind == pe.STITCH
    ] == expected


@pytest.mark.parametrize("triple", [False, True])
def test_closed_curves_remain_editable(triple: bool) -> None:
    base = design(run(triple=triple), run("second"))
    petal = VectorPath(
        closed=True,
        segments=(
            CubicBezierSegment(
                start=pt(0), control1=pt(0, 10), control2=pt(10, 10), end=pt(10)
            ),
            CubicBezierSegment(
                start=pt(10), control1=pt(10, -10), control2=pt(0, -10), end=pt(0)
            ),
        ),
    )
    change = edit(base, "run").model_copy(update={"path": petal})
    view = regenerate(change)
    first, second = view.edit_source.design.layers[0].objects
    assert first.geometry == petal and first.parameters == base.layers[0].objects[0].parameters
    assert second == base.layers[0].objects[1]
    assert view.revision == base.revision + 1 == view.plan.source_revision
    assert (
        regenerate(edit(view.edit_source.design, "run").model_copy(update={"path": petal}))
        is None
    )


def test_edit_requires_available_running_source() -> None:
    with pytest.raises(ValueError, match="Running"):
        regenerate(edit(design(satin()), "satin"))
    for flags in ({"visible": False}, {"locked": True}):
        base = design(run())
        locked = base.model_copy(update={"layers": (base.layers[0].model_copy(update=flags),)})
        for target in ("run", NewRunning(layer_id="one", thread_id="A", stitch_length_mm=2.5)):
            with pytest.raises(ValueError, match="unlocked"):
                regenerate(edit(locked, target))
        with pytest.raises(ValueError, match="unlocked"):
            regenerate(edit(design(run().model_copy(update=flags)), "run"))


def outline(*corners: Point2D, closed: bool = True) -> VectorPath:
    ends = (*corners[1:], corners[0]) if closed else corners[1:]
    return VectorPath(
        closed=closed,
        segments=tuple(
            LineSegment(start=a, end=b) for a, b in zip(corners, ends, strict=False)
        ),
    )


SQUARE = (pt(0), pt(20), pt(20, 20), pt(0, 20))


@pytest.mark.parametrize("triple", [False, True])
@pytest.mark.parametrize(
    ("after", "seam"),
    [
        pytest.param((pt(0), pt(20), pt(23, 22), pt(0, 20)), pt(23, 22), id="seam-moved"),
        pytest.param((pt(0), pt(20), pt(20, 15), pt(0, 20)), pt(20, 15), id="seam-slid"),
        pytest.param((pt(-5), pt(20), pt(20, 20), pt(0, 20)), pt(20, 20), id="other-moved"),
        pytest.param((pt(3, 3), pt(23, 3), pt(23, 23), pt(3, 23)), pt(23, 23), id="all-moved"),
        pytest.param((pt(0), pt(10), *SQUARE[1:]), pt(20, 20), id="node-added"),
        pytest.param((pt(0), pt(20), pt(0, 20)), pt(20), id="seam-deleted"),
    ],
)
def test_seam_follows_edited_outline(
    triple: bool, after: tuple[Point2D, ...], seam: Point2D
) -> None:
    def send(base: EmbroideryDesign, path: VectorPath | Point2D) -> PlanSnapshot:
        return regenerate(edit(base, "run").model_copy(update={"path": path}))

    view = send(design(run(triple=triple)), outline(*SQUARE))
    view = send(view.edit_source.design, pt(20, 20))
    view = send(view.edit_source.design, outline(*after))
    (obj,) = view.edit_source.design.layers[0].objects
    assert obj.geometry == outline(*after)
    assert obj.entry == obj.exit == seam
    assert view.plan.initial_position == seam
    assert [c.target for c in view.plan.commands if isinstance(c, Stitch)][-1] == seam


def test_open_path_hints_follow_its_ends() -> None:
    before, after = outline(pt(0), pt(20), closed=False), outline(pt(1), pt(25), closed=False)
    hinted = run().model_copy(
        update={"source_geometry": before, "entry": pt(0), "exit": pt(20)}
    )
    view = regenerate(edit(design(hinted), "run").model_copy(update={"path": after}))
    (obj,) = view.edit_source.design.layers[0].objects
    assert (obj.entry, obj.exit) == (pt(1), pt(25))
    closed = regenerate(
        edit(view.edit_source.design, "run").model_copy(update={"path": outline(*SQUARE)})
    )
    (obj,) = closed.edit_source.design.layers[0].objects
    assert obj.entry is obj.exit is None
