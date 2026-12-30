import json
import secrets
from pathlib import Path

import pyembroidery as pe
import pytest
from fastapi.testclient import TestClient
from shapely.geometry import LineString, Polygon

from app.core.config import Settings
from app.domain.geometry import CubicBezierSegment, LineSegment, VectorPath
from app.domain.plan import Jump, Stitch
from app.engines.dst import encode
from app.engines.plan_review import EditSource, PlanSnapshot
from app.geometry import Affine
from app.main import create_app
from app.preview import build_example, example, open_project, regenerate
from app.transforms import Transform, transform_object, transformed
from tests.stitch_sequence import design, run, satin
from tests.tatami_fill import pt
from tests.test_preview import project


def change(view: PlanSnapshot, matrix: tuple[float, ...], *ids: str) -> Transform:
    return Transform(
        source=view.edit_source, revision=view.revision, object_ids=ids, matrix=matrix
    )


def test_line_regeneration_and_dst(tmp_path: Path) -> None:
    before = example("line")
    original = before.model_dump_json()
    after = regenerate(change(before, (2, 0, 0, 1, 0, 0), "line"))
    assert before.model_dump_json() == original
    assert after.revision == after.plan.source_revision == before.revision + 1
    with pytest.raises(ValueError, match="Stale source"):
        encode(before.model_copy(update={"edit_source": after.edit_source}))
    for view, n in [(before, 8), (after, 16)]:
        assert view.plan.statistics.stitches == n
        assert all(p["role"] not in ("TIE_IN", "TIE_OFF") for p in view.provenance)
        assert view.edit_source.design.layers[0].objects[0].parameters.stitch_length_mm == 2.5
        path = tmp_path / f"line{n}.dst"
        path.write_bytes(encode(view).data)
        decoded = pe.read_dst(str(path))
        assert [(x, y) for x, y, kind in decoded.stitches if kind == pe.STITCH] == [
            (i * 25, 0) for i in range(1, n + 1)
        ]
    assert regenerate(change(before, (1, 0, 0, 1, 0, 0), "line")) is None
    assert regenerate(change(before, (1, 0, 0, -1, 0, 0), "line")) is None


@pytest.mark.parametrize(
    ("matrix", "angle"),
    [((0, 1, -1, 0, 12, -2), 90), ((-1, 0, 0, 1, 30, 2), 180), ((1.5, 0, 0, 2, -3, 4), 0)],
)
def test_hole_containment(matrix: tuple[float, ...], angle: int) -> None:
    old = example("hole")
    assert old.plan.commands[21].kind == "JUMP"
    assert old.plan.commands[21].target == pt(8, 3.5)
    view = regenerate(change(old, matrix, "tatami"))
    obj = view.edit_source.design.layers[0].objects[0]
    assert obj.parameters.angle_deg == angle
    shape = obj.source_geometry
    region = Polygon(
        [(p.x, p.y) for p in shape.exterior.points],
        [[(p.x, p.y) for p in hole.points] for hole in shape.holes],
    )
    previous = view.plan.initial_position
    for cmd in view.plan.commands:
        if isinstance(cmd, Stitch):
            segment = LineString([(previous.x, previous.y), (cmd.target.x, cmd.target.y)])
            assert region.buffer(1e-8).covers(segment)
        if isinstance(cmd, (Jump, Stitch)):
            previous = cmd.target
    assert view.plan.statistics.trims >= 4


def test_curves_group_locks_and_hints() -> None:
    curve = VectorPath(
        closed=False,
        segments=(
            CubicBezierSegment(start=pt(0), control1=pt(1, 4), control2=pt(2, 4), end=pt(3)),
        ),
    )
    first = run().model_copy(update={"source_geometry": curve})
    other = run("other", x=10, end=14)
    base = build_example(design(first, other))
    assert base.outlines[0].target.bounds.max_y == 3
    moved = regenerate(change(base, (0, 1, -1, 0, 6, -1), "run", "other"))
    a, b = moved.edit_source.design.layers[0].objects
    assert a.source_geometry.segments[0].control1 == pt(2, 0)
    assert b.source_geometry.points[0] == pt(6, 9)
    assert (a.id, b.id) == ("run", "other")
    assert (a.parameters, b.parameters) == (first.parameters, other.parameters)
    rail = satin()
    guide = LineSegment(start=pt(1), end=pt(1, 8))
    rail = rail.model_copy(
        update={
            "entry": pt(0),
            "exit": pt(2, 8),
            "source_geometry": rail.geometry.model_copy(update={"guides": (guide,)}),
        }
    )
    flip = Affine.reflect_vertical(2)
    result = transform_object(rail, flip)
    assert result.geometry.guides == (flip.apply(guide),)
    assert result.entry == pt(4) and result.exit == pt(2, 8)
    assert result.geometry.left_rail == flip.apply(rail.geometry.left_rail)
    for target in ("object", "layer"):
        for flag in ({"locked": True}, {"visible": False}):
            d = design(first.model_copy(update=flag) if target == "object" else first, other)
            if target == "layer":
                d = d.model_copy(update={"layers": (d.layers[0].model_copy(update=flag),)})
            edit = change(base, (1, 0, 0, 1, 1, 2), "run", "other")
            with pytest.raises(ValueError, match="unlocked"):
                transformed(
                    edit.model_copy(
                        update={"source": EditSource(profile="workspace-v1", design=d)}
                    )
                )


def test_rejected_regeneration_and_import(tmp_path: Path) -> None:
    token = secrets.token_urlsafe()
    settings = Settings.from_environment(token).model_copy(update={"database": tmp_path / "db"})
    with TestClient(create_app(settings)) as client:
        url = "/api/v1/preview/transform"
        assert client.post(url).status_code == 401
        client.headers.update({"Authorization": f"Bearer {token}"})
        view = example("line")
        raw = encode(view).data
        edit = change(view, (2, 0, 0, 1, 0, 0), "line").model_dump(mode="json")
        for failure in (
            {"revision": 99},
            {"object_ids": ["missing"]},
            {"matrix": [0, 0, 0, 1, 0, 0]},
            {"matrix": [1, 0, 0, 1, 1e10, 0]},
            {"matrix": [1, 0, 0, 1, "NaN", 0]},
            {"matrix": [1e-11, 0, 0, 1, 0, 0]},
        ):
            assert client.post(url, json={**edit, **failure}).status_code == 422
        assert encode(view).data == raw
        hole = example("hole")
        previous = encode(hole).data
        too_thin = change(hole, (1, 0, 0, 0.01, 0, 0), "tatami")
        failure = client.post(url, json=too_thin.model_dump(mode="json"))
        assert failure.status_code == 422 and "No scanline" in failure.text
        assert encode(hole).data == previous
        assert client.post(url, json=edit).json()["revision"] == 2
        imported = open_project(json.dumps(project()).encode())
        assert imported.edit_source is None and encode(imported).data
