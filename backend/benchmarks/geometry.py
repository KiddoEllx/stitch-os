"""Optional benchmark. Run from backend with python -m benchmarks.geometry."""

import platform
import statistics
import sys
from collections.abc import Callable
from time import perf_counter

import numpy
import pydantic
import shapely

from app.domain.geometry import (
    CubicBezierSegment,
    Point2D,
    PolygonGeometry,
    Polyline,
    VectorPath,
)
from app.geometry import PathMeasure
from app.geometry.polygons import area, validate_polygon
from app.geometry.scanlines import clip


def report(label: str, work: Callable[[], int | float]) -> None:
    expected = work()
    times = []
    for _ in range(5):
        start = perf_counter()
        actual = work()
        times.append((perf_counter() - start) * 1000)
        if actual != expected:
            raise RuntimeError(f"{label} returned inconsistent results")
    print(
        f"{label}: median {statistics.median(times):.3f} ms "
        f"(range {min(times):.3f} to {max(times):.3f}), result {expected}"
    )


def square(x: float, y: float, size: float) -> Polyline:
    return Polyline(
        points=tuple(
            Point2D(x=x + a, y=y + b) for a, b in ((0, 0), (size, 0), (size, size), (0, size))
        ),
        closed=True,
    )


def measured_paths() -> None:
    for count in (10_000, 100_000):
        path = Polyline(
            points=tuple(Point2D(x=i / 100, y=(i % 7) / 100) for i in range(count)),
            closed=False,
        )
        report(
            f"{count} vertices, build distance index",
            lambda path=path: PathMeasure(path).length,
        )
        index = PathMeasure(path)
        report(
            f"{count} vertices, 1000 lookups",
            lambda index=index: sum(index.at_fraction(i / 999).x for i in range(1000)),
        )


def main() -> None:
    print(platform.platform(), platform.machine(), platform.processor(), sys.version)
    print(
        f"Shapely {shapely.__version__}, GEOS {shapely.geos_version_string}, "
        f"NumPy {numpy.__version__}, Pydantic {pydantic.__version__}"
    )
    measured_paths()
    curves = VectorPath(
        closed=False,
        segments=tuple(
            CubicBezierSegment(
                start=Point2D(x=i * 5, y=0),
                control1=Point2D(x=i * 5 + 1, y=4),
                control2=Point2D(x=i * 5 + 4, y=-4),
                end=Point2D(x=i * 5 + 5, y=0),
            )
            for i in range(32)
        ),
    )
    report(
        "32 cubic segments, index (0.01 mm deviation and length budget)",
        lambda: PathMeasure(curves, length_error_mm=0.01).length,
    )
    shape = PolygonGeometry(
        exterior=square(0, 0, 100),
        holes=tuple(square(i * 10 + 2, j * 10 + 2, 5) for i in range(10) for j in range(10)),
    )
    report(
        "100 holes, validate and measure", lambda: len(validate_polygon(shape)) + area(shape)
    )
    report(
        "100 holes, 31 degree sections at 0.5 mm",
        lambda: sum(len(row.segments) for row in clip(shape, 31, 0.5)),
    )


if __name__ == "__main__":
    main()
