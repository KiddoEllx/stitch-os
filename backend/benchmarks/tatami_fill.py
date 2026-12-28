"""Optional benchmark. Run python -m benchmarks.tatami_fill from backend."""

import gc
import platform
import tracemalloc
from collections.abc import Iterator
from statistics import median
from time import perf_counter

import pydantic
import shapely

from app.domain.parameters import TatamiFillParameters
from app.engines.tatami_fill import StaggerMode, Status, generate, stagger_pattern
from app.engines.tatami_fill.preparation import Areas
from tests.tatami_fill import box, circle, opts, params


def workloads() -> Iterator[tuple[str, Areas, TatamiFillParameters, int | None]]:
    for n in (1000, 10000, 100000):
        yield str(n), box(w=400, h=n / 100), params(), n
    holes = tuple(
        box(x * 10 + 3, y * 10 + 3, 4, 4).exterior for x in range(10) for y in range(10)
    )
    yield "100 holes", box(w=100, h=100, holes=holes), params(), None
    yield (
        "islands",
        tuple(box(x * 24, y * 12) for x in range(10) for y in range(10)),
        params(),
        5000,
    )
    yield (
        "45 deg",
        box(w=200, h=100),
        params(45, stagger=stagger_pattern(StaggerMode.HALF_STAGGER)),
        None,
    )
    yield "cubic", circle(), params(spacing=0.2), None
    yield "offset", box(w=200, h=100), params(comp=0.2), None


def main() -> None:
    print(
        platform.platform(),
        platform.processor(),
        platform.python_version(),
        pydantic.__version__,
        shapely.__version__,
        shapely.geos_version_string,
        flush=True,
    )
    options = opts()
    for name, area, p, expected in workloads():
        warm = generate(area, p, options=options)
        stats = warm.statistics
        assert warm.status != Status.ERROR and stats, warm.diagnostics
        assert expected is None or stats.stitch_count == expected
        del warm
        times = []
        for _ in range(3):
            gc.collect()
            start = perf_counter()
            r = generate(area, p, options=options)
            times.append((perf_counter() - start) * 1000)
            assert r.statistics == stats
            del r
        gc.collect()
        tracemalloc.start()
        r = generate(area, p, options=options)
        peak = tracemalloc.get_traced_memory()[1]
        tracemalloc.stop()
        assert r.statistics == stats
        del r
        print(
            f"{name} | {stats.row_count} | {stats.fragment_count} | {stats.stitch_count} | "
            f"{median(times):.3f} | {min(times):.3f}-{max(times):.3f} | {peak / 2**20:.2f}",
            flush=True,
        )


if __name__ == "__main__":
    main()
