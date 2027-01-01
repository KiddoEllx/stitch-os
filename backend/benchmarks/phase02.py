"""Fixtures and independent file checks for tests/phase02.ps1."""

import json
import platform
import sys
from hashlib import sha256
from pathlib import Path
from time import perf_counter

import pyembroidery as pe
from shapely import LineString, box

from app.engines.dst import encode
from app.preview import build_example
from app.workspace import open_workspace
from tests.stitch_sequence import design, fill
from tests.tatami_fill import box as rectangle
from tests.test_dst import check_saved
from tests.test_editor_audit import boundary, separated
from tests.test_phase01 import build, raw_records, verify
from tests.test_workspace import save


def prepare(folder: Path) -> dict:
    build(folder, "hole")
    (folder / "mixed.stitchos").write_bytes(save(separated()))
    for name, delta in (("below", -1), ("exact", 0), ("above", 1)):
        (folder / f"{name}.stitchos").write_bytes(boundary(delta))
    source = design(fill(rectangle(w=400, h=1000)))
    start = perf_counter()
    view = build_example(source)
    generated = perf_counter()
    assert view.plan.statistics.stitches == 100_000
    data = save(view)
    serialized = perf_counter()
    (folder / "large.stitchos").write_bytes(data)
    written = perf_counter()
    assert open_workspace(data) == view
    return {
        "platform": platform.platform(),
        "statistics": view.plan.statistics.model_dump(mode="json"),
        "generation_sequence_preview_s": generated - start,
        "serialize_revalidate_s": serialized - generated,
        "write_s": written - serialized,
        "open_revalidate_compare_s": perf_counter() - written,
        "project_bytes": len(data),
        "preview_bytes": len(view.model_dump_json(exclude_none=True).encode()),
    }


def decode(folder: Path, key: str, project: str) -> dict:
    view = open_workspace((folder / f"{project}.stitchos").read_bytes())
    path = folder / f"{key}.dst"
    data = path.read_bytes()
    records = raw_records(data)
    start = perf_counter()
    expected = encode(view)
    encode_s = perf_counter() - start
    # The Phase 01 checker also compares each sewn target to the plan using
    # independent rational rounding, and the complete stream to pyembroidery.
    assert records == check_saved(path, view, expected)
    sheet = (folder / f"{key}.txt").read_bytes()
    assert sheet == expected.sheet.encode()
    ids = [line.split(". ", 1)[1].split(" | ")[0] for line in sheet.decode().splitlines()[2:]]
    plan = view.plan
    assert ids == [plan.initial_thread_id] + [
        c.thread_id for c in plan.commands if c.kind == "COLOR_CHANGE"
    ]
    if project == "mixed":
        assert view == separated()
        origin = plan.initial_position
        opening = box(38, 3, 42, 7)
        start = (origin.x, origin.y)
        for x, y, kind in records:
            end = origin.x + x / 10, origin.y + y / 10
            if kind == pe.STITCH:
                assert LineString([start, end]).relate_pattern(opening, "F**F*****")
            start = end
    targets = [(x, y) for x, y, k in records if k == pe.STITCH]
    result = {
        "label": data[:19].decode(),
        "bytes": len(data),
        "sha256": sha256(data).hexdigest(),
        "sewn": len(targets),
        "target_sha256": sha256(json.dumps(targets).encode()).hexdigest(),
        "changes": [i for i, (_, _, k) in enumerate(records, 1) if k == pe.COLOR_CHANGE],
        "thread_ids": ids,
    }
    if project == "large":
        result["encode_s"] = encode_s
    return result


def compare(folder: Path) -> dict:
    results = {
        key: decode(folder, key, "badge" if key == "restored" else key)
        for key in ("badge", "restored", "mixed", "large", "underlay")
    }
    saved = open_workspace((folder / "underlay.stitchos").read_bytes())
    assert sum(b["role"] == "UNDERLAY" for b in saved.provenance) == 1
    assert results["underlay"]["sewn"] > results["mixed"]["sewn"]
    assert results["badge"] == results["restored"]
    for suffix in ("dst", "txt", "stitchos"):
        original = (folder / f"badge.{suffix}").read_bytes()
        assert original == (folder / f"restored.{suffix}").read_bytes()
    assert results["badge"]["thread_ids"] == ["A", "B"]
    results["hole"] = verify(folder, "hole")
    return results


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Assertions required")
    action, directory = sys.argv[1:]
    root = Path(directory)
    result = {"prepare": prepare, "compare": compare}[action](root)
    (root / f"{action}.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(result)
