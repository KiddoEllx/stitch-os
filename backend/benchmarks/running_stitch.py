"""Optional measured workloads. Run from backend with python -m benchmarks.running_stitch."""

import gc
import platform
import tracemalloc
from collections.abc import Iterator
from statistics import median
from time import perf_counter

import pydantic

from app.domain.geometry import (
    CubicBezierSegment,
    LineSegment,
    Path,
    Point2D,
    Polyline,
    VectorPath,
)
from app.domain.parameters import RunningStitchParameters, TripleRunningParameters
from app.engines.running_stitch import RunningOptions, generate


def p(x: float, y: float = 0) -> Point2D:
    return Point2D(x=x, y=y)


def workloads() -> Iterator[tuple[str, Path | LineSegment, int, int | None]]:
    for count in (1000, 10000, 100000):
        yield f"line {count}", LineSegment(start=p(0), end=p(count * 2.5)), 1, count
    curve = VectorPath(
        segments=tuple(
            CubicBezierSegment(
                start=p(i * 10),
                control1=p(i * 10, 10),
                control2=p(i * 10 + 10, -10),
                end=p(i * 10 + 10),
            )
            for i in range(32)
        ),
        closed=False,
    )
    yield "32 inflected cubics", curve, 1, None
    corners = Polyline(points=tuple(p(i * 2, (i % 2) * 2) for i in range(2001)), closed=False)
    yield "1999 right angles", corners, 1, 4000
    yield "triple line 10000", LineSegment(start=p(0), end=p(25000)), 3, 30000


def main() -> None:
    print(
        platform.platform(),
        platform.processor(),
        platform.python_version(),
        pydantic.__version__,
    )
    options = RunningOptions()
    for name, path, repeat, expected in workloads():
        parameters = (
            RunningStitchParameters(stitch_length_mm=2.5)
            if repeat == 1
            else TripleRunningParameters(stitch_length_mm=2.5, repeat_count=repeat)
        )
        warm = generate(path, parameters, options=options)
        reference = warm.statistics
        assert reference and (expected is None or reference.stitch_count == expected), (
            warm.diagnostics
        )
        del warm
        times = []
        for _ in range(3):
            gc.collect()
            started = perf_counter()
            result = generate(path, parameters, options=options)
            times.append(1000 * (perf_counter() - started))
            assert result.statistics == reference
            del result
        gc.collect()
        tracemalloc.start()
        result = generate(path, parameters, options=options)
        peak = tracemalloc.get_traced_memory()[1]
        tracemalloc.stop()
        assert result.statistics == reference
        del result
        print(
            f"{name} | {reference.stitch_count} | {median(times):.3f} ms | "
            f"{min(times):.3f}-{max(times):.3f} ms | {peak / (1024**2):.2f} MiB",
            flush=True,
        )


if __name__ == "__main__":
    main()
