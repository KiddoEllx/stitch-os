"""Generate an isolated schema 1 project for desktop measurement."""

from time import perf_counter

from app.core.config import ROOT
from app.domain.project import EmbroideryProject
from app.domain.serialization import serialize_project
from app.engines.stitch_sequence import sequence
from app.preview import open_project
from tests.stitch_sequence import design, fill, generated
from tests.tatami_fill import box


def main() -> None:
    item = fill(box(w=400, h=1000))
    d = design(item)
    start = perf_counter()
    results = generated(item)
    gen = perf_counter()
    r = sequence(d, results)
    seq = perf_counter()
    assert r.plan and r.plan.statistics.stitches == 100000, r.diagnostics
    print(r.plan.statistics, "generation", gen - start, "sequence", seq - gen)
    data = serialize_project(
        EmbroideryProject(
            schema_version=1,
            id="benchmark",
            name="100k",
            created_at="2026-01-01T00:00:00Z",
            updated_at="2026-01-01T00:00:00Z",
            design=d,
            stitch_plan=r.plan,
        )
    ).encode()
    path = ROOT.parent / ".tools/viewer-100k.json"
    path.parent.mkdir(exist_ok=True)
    path.write_bytes(data)
    start = perf_counter()
    view = open_project(data)
    loaded = perf_counter()
    response = view.model_dump_json(exclude_none=True)
    print(
        path,
        len(data),
        len(response),
        "validation",
        loaded - start,
        "encode",
        perf_counter() - loaded,
    )


if __name__ == "__main__":
    main()
