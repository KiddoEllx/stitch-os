"""Independent file checks for tests/reference.ps1 -Combined."""

import json
import sys
from hashlib import sha256
from math import cos, radians, sin
from pathlib import Path

import pyembroidery as pe
from shapely import Point, Polygon

from app.engines.dst import encode
from app.workspace import open_workspace
from tests.test_dst import check_saved
from tests.test_phase01 import raw_records

# Traced rectangle corners in oriented pixels, as drawn by reference.ps1.
CORNERS = ((500, 400), (1500, 400), (1500, 900), (500, 900))


def outline() -> Polygon:
    """Place the corners with the crop, 0.05 mm pixels, 30° turn and center (3, -2)."""
    c, s = cos(radians(30)), sin(radians(30))
    offsets = [((x - 1050) / 20, (600 - y) / 20) for x, y in CORNERS]
    return Polygon([(3 + c * a - s * b, -2 + s * a + c * b) for a, b in offsets])


def unpack(data: bytes) -> tuple[bytes, bytes]:
    """Return the embedded original and the workspace of a version 10 container."""
    assert data[:9] == b"STITCHOS\x0a"
    start = 131 + 3 * data[129]
    end = start + int.from_bytes(data[20:24], "little")
    return data[start:end], data[end:]


def compare(folder: Path) -> dict:
    original = (folder / "original.jpg").read_bytes()
    results = {}
    for key, revision in (("combined", 1), ("recovered", 2)):
        image, workspace = unpack((folder / f"{key}.stitchos").read_bytes())
        assert image == original
        view = open_workspace(workspace)
        assert view.saved_stitches is None
        assert view.plan.source_revision == revision
        path = folder / f"{key}.dst"
        data = path.read_bytes()
        expected = encode(view)
        # The record decoder, pyembroidery and exact rounding of the plan must agree.
        records = raw_records(data)
        assert records == check_saved(path, view, expected)
        assert (folder / f"{key}.txt").read_bytes() == expected.sheet.encode()
        origin = view.plan.initial_position
        sewn = [
            Point(origin.x + x / 10, origin.y + y / 10)
            for x, y, kind in records
            if kind == pe.STITCH
        ]
        assert len(sewn) == view.plan.statistics.stitches
        results[key] = {
            "image_sha256": sha256(image).hexdigest(),
            "dst_bytes": len(data),
            "dst_sha256": sha256(data).hexdigest(),
            "sewn": len(sewn),
        }
        if key == "combined":
            edge = outline().exterior
            distance = max(edge.distance(p) for p in sewn)
            results[key]["largest_distance_mm"] = distance
            # Pointer and DST rounding together stay below 0.2 mm.
            assert distance < 0.2
    return results


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Assertions required")
    root = Path(sys.argv[1])
    result = compare(root)
    (root / "compare.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(result)
