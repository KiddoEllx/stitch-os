"""Run python -m tests.test_preview to refresh the cross-language fixture."""

import json
import secrets
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import ROOT, Settings
from app.domain.design import EmbroideryObject
from app.domain.parameters import Underlay, UnderlayLayer
from app.domain.project import EmbroideryProject
from app.domain.serialization import serialize_project
from app.engines.stitch_sequence import SequenceOptions, replay, sequence
from app.main import create_app
from app.preview import MAX_BYTES, example, open_project, preview, reference, states
from tests.stitch_sequence import design, fill, generated, run, satin
from tests.tatami_fill import box, holed

FIXTURE = ROOT.parent / "frontend/src/viewer/test/plans.json"


def padded() -> EmbroideryObject:
    obj = satin()
    layer = UnderlayLayer(kind="CENTER_RUN", stitch_length_mm=2.5, inset_mm=0.5)
    settings = obj.parameters.model_copy(update={"underlay": Underlay(layers=(layer,))})
    return obj.model_copy(update={"parameters": settings})


def lined() -> EmbroideryObject:
    obj = fill(holed())
    layers = (
        UnderlayLayer(kind="EDGE_RUN", stitch_length_mm=3, inset_mm=0.5),
        UnderlayLayer(kind="TATAMI", stitch_length_mm=3, spacing_mm=3, inset_mm=0.5),
    )
    settings = obj.parameters.model_copy(update={"underlay": Underlay(layers=layers)})
    return obj.model_copy(update={"parameters": settings})


def fixtures() -> dict:
    cases = {
        "solid": ((fill(),), SequenceOptions()),
        "hole": ((fill(holed()),), SequenceOptions()),
        "mixed": (
            (run(triple=True), satin(), fill(box(h=1))),
            SequenceOptions(tie_in=True, tie_off=True, stop_after=("run",)),
        ),
        "underlay": ((run(), padded()), SequenceOptions(tie_in=True, tie_off=True)),
        "fill_underlay": ((lined(),), SequenceOptions(tie_in=True, tie_off=True)),
    }
    out = {}
    for key, (objects, opts) in cases.items():
        d = design(*objects)
        results = generated(*objects)
        plan = sequence(d, results, options=opts).plan
        assert plan
        audited = replay(plan, d, results, options=opts)
        stats = audited.statistics
        assert stats
        view = preview(d, plan, audited)
        checkpoints = [
            [p.x, p.y, thread, attached, sewn, moves]
            for p, thread, attached, sewn, moves in states(plan)
        ]
        assert checkpoints[-1] == [
            stats.final_position.x,
            stats.final_position.y,
            stats.final_thread_id,
            stats.thread_attached,
            stats.underlay_stitches + stats.original_stitches + stats.tie_stitches,
            stats.underlay_stitches
            + stats.original_stitches
            + stats.tie_stitches
            + stats.jumps,
        ]
        out[key] = dict(
            view=view.model_dump(mode="json", exclude_none=True),
            checkpoints=checkpoints,
            ties=stats.tie_stitches,
            underlay=stats.underlay_stitches,
            sewn=stats.original_length_mm + stats.underlay_length_mm + stats.tie_length_mm,
            travel=stats.travel_mm,
        )
    return out


def project() -> dict:
    return json.loads(
        serialize_project(
            EmbroideryProject(
                schema_version=1,
                id="saved",
                name="Project",
                created_at="2026-01-01T00:00:00Z",
                updated_at="2026-01-01T00:00:00Z",
                design=reference(),
                stitch_plan=example("hole").plan,
            )
        )
    )


def test_contract() -> None:
    data = fixtures()
    assert json.loads(FIXTURE.read_text(encoding="utf8")) == data
    hole = example("hole")
    assert (
        hole.plan.model_dump(mode="json")["commands"]
        == data["hole"]["view"]["plan"]["commands"]
    )
    assert len(hole.provenance or ()) > 1
    star = example("motif")
    assert len(star.palette.threads) == 3
    assert star.plan.statistics.color_changes == 2
    assert star.plan.statistics.trims > 0


def test_transport(tmp_path: Path) -> None:
    token = secrets.token_urlsafe()
    settings = Settings.from_environment(token).model_copy(update={"database": tmp_path / "db"})
    with TestClient(create_app(settings)) as client:
        url = "/api/v1/preview/project"
        assert client.post(url).status_code == 401
        client.headers.update(
            {"Authorization": f"Bearer {token}", "Origin": "https://example.org"}
        )
        data = project()
        response = client.post(url, json=data)
        assert "access-control-allow-origin" not in response.headers
        assert response.json()["plan"] == data["stitch_plan"]
        assert "edit_source" not in response.json()
        saved = response.json()["review_layers"][0]["objects"][0]
        assert saved["id"] == "tatami" and "source_geometry" not in saved
        shape = data["design"]["layers"][0]["objects"][0]["source_geometry"]
        assert response.json()["outlines"] == [
            {"thread_id": "A", "path": path} for path in (shape["exterior"], *shape["holes"])
        ]
        data["design"]["layers"][0]["visible"] = False
        assert client.post(url, json=data).json()["outlines"] == []
        shape["holes"][0]["closed"] = False
        assert client.post(url, json=data).status_code == 422
        assert "provenance" not in response.json()
        assert client.post(url, content=b"[").status_code == 422
        assert client.post(url, content=b" " * (MAX_BYTES + 1)).status_code == 413


def test_visible_source_order_and_rails() -> None:
    data = project()
    layer = data["design"]["layers"][0]
    obj = layer["objects"][0]
    layer["objects"].append(dict(obj, id="hidden", visible=False))
    layer["objects"].append(dict(obj, id="locked", locked=True))
    view = open_project(json.dumps(data).encode())
    assert len(view.outlines) == 4
    assert view.outlines[:2] == view.outlines[2:]
    paths = fixtures()["mixed"]["view"]["outlines"]
    assert [p["thread_id"] for p in paths] == ["A", "B", "B", "A"]
    rails = satin().source_geometry
    assert [p["path"] for p in paths[1:3]] == [
        rail.model_dump(mode="json") for rail in (rails.left_rail, rails.right_rail)
    ]


def test_imported_curves_and_manual_positions_are_source_data() -> None:
    data = project()
    obj = data["design"]["layers"][0]["objects"][0]
    a, b, c = ({"x": x, "y": y} for x, y in [(100, 2), (103, 1), (102, 4)])
    curve = {
        "kind": "vector_path",
        "closed": False,
        "segments": [
            dict(kind="quadratic", start=a, control=b, end=c),
            dict(kind="cubic", start=c, control1=b, control2=c, end=b),
        ],
    }
    manual = {"positions": [b, a]}
    data["design"]["layers"].append(
        dict(
            id="more",
            name="More",
            objects=[
                dict(
                    obj,
                    id="curve",
                    source_geometry=curve,
                    parameters=run().parameters.model_dump(mode="json"),
                ),
                dict(
                    obj,
                    id="manual",
                    source_geometry=None,
                    parameters=dict(stitch_type="MANUAL", path=manual),
                ),
            ],
        )
    )
    view = open_project(json.dumps(data).encode())
    assert [p.path.model_dump(mode="json") for p in view.outlines[-2:]] == [curve, manual]
    assert view.plan == example("hole").plan


@pytest.mark.parametrize(
    ("change", "reason"),
    [
        ("version", "version"),
        ("missing", "No stitch"),
        ("stale", "stale"),
        ("thread", "thread"),
        ("empty", "Empty"),
        ("trim", "TRIM"),
        ("move", "movement"),
        ("draft", "Draft"),
        ("many", "limit"),
        ("early", "END"),
        ("redundant", "Redundant"),
    ],
)
def test_invalid(change: str, reason: str) -> None:
    data = project()
    plan = data["stitch_plan"]
    match change:
        case "version":
            data["schema_version"] = 2
        case "missing":
            del data["stitch_plan"]
        case "stale":
            data["design"]["revision"] += 1
        case "thread":
            plan["initial_thread_id"] = "B"
        case "empty":
            plan["commands"] = [{"kind": "END"}]
        case "trim":
            plan["commands"].insert(0, {"kind": "TRIM"})
        case "move":
            plan["commands"][0]["target"] = plan["initial_position"]
        case "draft":
            plan["commands"].pop()
            plan["finalized"] = False
        case "many":
            plan["commands"] = [None] * 150001
        case "early":
            plan["commands"].insert(0, {"kind": "END"})
        case "redundant":
            plan["commands"].insert(0, {"kind": "COLOR_CHANGE", "thread_id": "A"})
    with pytest.raises(ValueError, match=reason):
        open_project(json.dumps(data).encode())


if __name__ == "__main__":
    FIXTURE.parent.mkdir(parents=True, exist_ok=True)
    FIXTURE.write_text(json.dumps(fixtures(), indent=2) + "\n", encoding="utf8")
