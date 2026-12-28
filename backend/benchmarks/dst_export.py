"""Generate and independently reopen disposable DSTs in a new ignored directory."""

import os
from pathlib import Path
from tempfile import mkdtemp
from time import perf_counter

from app.core.config import ROOT
from app.engines.dst import encode
from app.engines.stitch_sequence import sequence
from app.preview import build_example, example, preview, reference
from tests.stitch_sequence import design, fill, generated
from tests.tatami_fill import box
from tests.test_dst import check_saved


def main() -> None:
    parent = ROOT.parent / ".tools"
    parent.mkdir(exist_ok=True)
    directory = Path(mkdtemp(prefix="dst-reference-", dir=parent))
    print(directory)
    for key, view in (
        ("solid", build_example(reference(False))),
        ("hole", example("hole")),
        ("star", example("motif")),
    ):
        result = encode(view)
        path = directory / (key + ".dst")
        path.write_bytes(result.data)
        path.with_suffix(".txt").write_bytes(result.sheet.encode())
        check_saved(path, view, result)
        print(key, result.report)
    item = fill(box(w=400, h=1000))
    design_snapshot = design(item)
    source = sequence(design_snapshot, generated(item))
    snapshot = preview(design_snapshot, source.plan)
    start = perf_counter()
    serialized = snapshot.model_dump_json(exclude_none=True).encode()
    serialized_at = perf_counter()
    result = encode(snapshot)
    encoded_at = perf_counter()
    assert result.report.stitches == 100000
    path = directory / "large.dst"
    with path.open("xb") as f:
        f.write(result.data)
        f.flush()
        os.fsync(f.fileno())
    saved = perf_counter()
    check_saved(path, snapshot, result)
    print(
        f"{len(serialized)} input bytes, {result.report.records} records, "
        f"{len(result.data)} output bytes"
    )
    print(
        f"serialize {serialized_at - start:.6f}s, "
        f"encode + validate {encoded_at - serialized_at:.6f}s, disk {saved - encoded_at:.6f}s"
    )


if __name__ == "__main__":
    main()
