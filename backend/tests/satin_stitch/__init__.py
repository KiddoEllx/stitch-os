"""Deterministic satin fixtures, all coordinates in millimeters."""

from itertools import pairwise
from math import cos, hypot, sin, tau

from app.domain.geometry import (
    CubicBezierSegment,
    LineSegment,
    Point2D,
    Polyline,
    SatinColumn,
)
from app.domain.parameters import SatinStitchParameters, SplitSettings, Underlay, UnderlayLayer
from app.engines.satin_stitch import (
    SatinOptions,
    SatinStitchResult,
    Status,
    column_from_rails,
)


def p(x: float, y: float = 0) -> Point2D:
    return Point2D(x=x, y=y)


def line(a: Point2D, b: Point2D) -> LineSegment:
    return LineSegment(start=a, end=b)


def params(
    spacing: float = 0.4, maximum: float = 10, comp: float = 0, split: float | None = None
) -> SatinStitchParameters:
    return SatinStitchParameters(
        spacing_mm=spacing,
        maximum_stitch_length_mm=maximum,
        pull_compensation_mm=comp,
        split=SplitSettings(maximum_piece_length_mm=split) if split else None,
        underlay=Underlay(layers=(UnderlayLayer(kind="NONE"),)),
    )


def opts(**values: object) -> SatinOptions:
    return SatinOptions(spacing_convention="SAME_SIDE", **values)


def straight(width: float = 4, length: float = 20) -> SatinColumn:
    return column_from_rails(line(p(0), p(length)), line(p(0, width), p(length, width)))


def circle(radius: float, n: int = 256, phase: float = 0) -> Polyline:
    return Polyline(
        points=tuple(
            p(radius * cos(phase + i * tau / n), radius * sin(phase + i * tau / n))
            for i in range(n)
        ),
        closed=True,
    )


def curved() -> SatinColumn:
    def rail(y: float) -> CubicBezierSegment:
        return CubicBezierSegment(
            start=p(0, y), control1=p(6, y + 6), control2=p(14, y - 6), end=p(20, y)
        )

    return column_from_rails(rail(0), rail(4), (line(p(10), p(10, 4)),))


def positions(result: SatinStitchResult) -> list[Point2D]:
    assert result.status != Status.ERROR, result.diagnostics
    assert result.initial_position and result.statistics
    assert all(c.kind == "STITCH" for c in result.commands)
    assert result.final_position == result.commands[-1].target
    return [result.initial_position, *(c.target for c in result.commands)]


def lengths(result: SatinStitchResult) -> list[float]:
    lengths = [hypot(a.x - b.x, a.y - b.y) for a, b in pairwise(positions(result))]
    assert min(lengths) > 0
    return lengths
