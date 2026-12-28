"""Analytical running stitch fixtures and independent measurements."""

from itertools import pairwise
from math import hypot

from app.domain.geometry import LineSegment, Point2D, Polyline
from app.domain.parameters import RunningStitchParameters
from app.engines.running_stitch import RunningStitchResult, Status


def p(x: float, y: float = 0) -> Point2D:
    return Point2D(x=x, y=y)


def line(length: float) -> LineSegment:
    return LineSegment(start=p(0), end=p(length))


def single(length: float = 2.5) -> RunningStitchParameters:
    return RunningStitchParameters(stitch_length_mm=length)


rectangle = Polyline(points=(p(0), p(40), p(40, 30), p(0, 30)), closed=True)


def positions(result: RunningStitchResult) -> list[Point2D]:
    assert result.status != Status.ERROR, result.diagnostics
    assert result.initial_position is not None and result.statistics
    assert result.commands and all(c.kind == "STITCH" for c in result.commands)
    assert result.commands[-1].target == result.final_position
    return [result.initial_position, *(c.target for c in result.commands)]


def lengths(result: RunningStitchResult) -> list[float]:
    values = [hypot(a.x - b.x, a.y - b.y) for a, b in pairwise(positions(result))]
    assert min(values) > 0
    return values
