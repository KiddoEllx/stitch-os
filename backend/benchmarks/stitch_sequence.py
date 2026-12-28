"""Measure sequencing and its verification only. Run python -m benchmarks.stitch_sequence."""

import gc
import platform
import tracemalloc
from statistics import median
from time import perf_counter

import pydantic
import shapely

from app.engines.stitch_sequence import sequence
from tests.stitch_sequence import design, fill, generated
from tests.tatami_fill import box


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
    holes = tuple(
        box(x * 10 + 3, y * 10 + 3, 4, 4).exterior for x in range(10) for y in range(10)
    )
    for name, area in [
        ("1k", box(w=400, h=10)),
        ("10k", box(w=400, h=100)),
        ("100k", box(w=400, h=1000)),
        ("holes", box(w=100, h=100, holes=holes)),
    ]:
        obj = fill(area)
        snapshot = design(obj)
        inputs = generated(obj)
        warm = sequence(snapshot, inputs)
        stats = warm.statistics
        assert stats and stats.original_stitches == inputs[0].statistics.stitch_count, (
            warm.diagnostics
        )
        del warm
        times = []
        for _ in range(3):
            gc.collect()
            begin = perf_counter()
            result = sequence(snapshot, inputs)
            times.append((perf_counter() - begin) * 1000)
            assert result.statistics == stats
            del result
        gc.collect()
        tracemalloc.start()
        result = sequence(snapshot, inputs)
        peak = tracemalloc.get_traced_memory()[1]
        tracemalloc.stop()
        assert result.statistics == stats
        del result
        print(
            f"{name} | {stats.fragment_count} | {stats.original_stitches} | {stats.jumps} | "
            f"{stats.trims} | {stats.total_commands} | {median(times):.3f} | "
            f"{min(times):.3f}-{max(times):.3f} | {peak / 2**20:.2f}",
            flush=True,
        )
        del inputs


if __name__ == "__main__":
    main()
