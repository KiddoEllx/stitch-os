"""Optional workloads. Run from backend with python -m benchmarks.satin_stitch."""

import gc
import platform
import tracemalloc
from collections.abc import Iterator
from statistics import median
from time import perf_counter

import pydantic
import shapely

from app.domain.geometry import SatinColumn
from app.domain.parameters import SatinStitchParameters, Underlay, UnderlayLayer
from app.engines.satin_stitch import Status, column_from_rails, generate
from tests.satin_stitch import circle, curved, line, opts, p, params, straight


def workloads() -> Iterator[tuple[str, SatinColumn, SatinStitchParameters, int | None]]:
    for n in (1000, 10000, 100000):
        yield f"straight {n}", straight(length=n / 5), params(), n
    shape = curved()
    guides = tuple(
        line(p(x, y), p(x, y + 4)) for x, y in ((4.8125, 1.6875), (10, 0), (15.1875, -1.6875))
    )
    yield (
        "guided cubic",
        column_from_rails(shape.left_rail, shape.right_rail, guides),
        params(),
        None,
    )
    yield (
        "variable",
        column_from_rails(line(p(0), p(200)), line(p(0, 2), p(200, 6))),
        params(),
        None,
    )
    yield "circle", column_from_rails(circle(20), circle(25)), params(), None
    yield "split", straight(8, 200), params(maximum=3, split=3), 3000
    yield "compensated", straight(length=200), params(comp=0.2), 1000
    ring = column_from_rails(circle(20), circle(25))
    for name, kinds in (
        ("center run", ("CENTER_RUN",)),
        ("edge run", ("EDGE_RUN",)),
        ("zigzag", ("ZIGZAG",)),
        ("edge run + zigzag", ("EDGE_RUN", "ZIGZAG")),
    ):
        layers = tuple(
            UnderlayLayer(
                kind=kind,
                stitch_length_mm=2.5,
                inset_mm=0.5,
                spacing_mm=2.0 if kind == "ZIGZAG" else None,
            )
            for kind in kinds
        )
        settings = params().model_copy(update={"underlay": Underlay(layers=layers)})
        yield f"straight 1000, {name}", straight(length=200), settings, 1000
        yield f"circle, {name}", ring, settings, None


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
    for name, shape, settings, expected in workloads():
        warm = generate(shape, settings, options=options)
        stats = warm.statistics
        assert warm.status != Status.ERROR and stats, warm.diagnostics
        assert expected is None or stats.stitch_count == expected
        del warm
        times = []
        for _ in range(3):
            gc.collect()
            start = perf_counter()
            result = generate(shape, settings, options=options)
            times.append((perf_counter() - start) * 1000)
            assert result.statistics == stats
            del result
        gc.collect()
        tracemalloc.start()
        result = generate(shape, settings, options=options)
        peak = tracemalloc.get_traced_memory()[1]
        tracemalloc.stop()
        assert result.statistics == stats
        del result
        print(
            f"{name} | {stats.traversal_count} | {stats.stitch_count} | "
            f"{median(times):.3f} | {min(times):.3f}-{max(times):.3f} | {peak / 2**20:.2f}",
            flush=True,
        )


if __name__ == "__main__":
    main()
