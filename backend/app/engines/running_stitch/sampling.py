"""Arc-length grids, bounded chord refinement and local quality adjustments."""

from bisect import bisect_left, bisect_right
from dataclasses import dataclass
from itertools import pairwise
from math import ceil, isfinite, ulp

from app.domain.geometry import Point2D
from app.geometry import PathMeasure
from app.geometry.precision import MAX_DEPTH, LimitError
from app.geometry.primitives import distance, point_segment_distance

from .models import Conflict, Distribution, RunningOptions
from .traversal import Traversal


@dataclass(frozen=True, slots=True)
class Needle:
    along: float
    point: Point2D


def _check(metric: PathMeasure, a: Needle, b: Needle) -> tuple[float, float]:
    """Maximum vertex deviation and its arc coordinate on this specific subpath."""
    lo = bisect_right(metric.cumulative, a.along)
    hi = bisect_left(metric.cumulative, b.along)
    worst, location = 0.0, a.along
    for i in range(lo, hi):
        gap = point_segment_distance(metric.points[i], a.point, b.point)
        if gap > worst:
            worst, location = gap, metric.cumulative[i]
    return worst, location


def _count(span: float, target: float, remaining: int) -> int:
    ratio = span / target
    if not isfinite(ratio) or ratio > remaining + 1:
        raise LimitError("Requested spacing exceeds the available stitch count")
    nearest = round(ratio)
    count = nearest if abs(ratio - nearest) <= 8 * ulp(ratio) else ceil(ratio)
    if remaining < max(1, count):
        raise LimitError("Requested spacing exceeds the available stitch count")
    return max(1, count)


def _grid(
    metric: PathMeasure,
    start: float,
    end: float,
    target: float,
    remaining: int,
    options: RunningOptions,
) -> list[Needle]:
    span = end - start
    count = _count(span, target, remaining)
    balanced = options.stitch_distribution_mode == Distribution.BALANCED
    if metric.closed and span == metric.length and count < 3:
        balanced, count = True, 3
    if count > remaining:
        raise LimitError("Closed path needs more stitches")
    if (
        options.redistribute_short_stitches
        and span - (count - 1) * target < options.minimum_stitch_length_mm
    ):
        balanced = True
        # A relaxed explicit maximum may allow fewer, better spaced intervals.
        maximum = options.maximum_stitch_length_mm
        if maximum and span / count < options.minimum_stitch_length_mm:
            lower = 3 if metric.closed and span == metric.length else 1
            count = min(
                count,
                max(lower, ceil(span / maximum), int(span / options.minimum_stitch_length_mm)),
            )
    interval = span / count if balanced else target
    grid = _positions(metric, start, end, interval, count)
    maximum = options.maximum_stitch_length_mm
    if maximum is not None and any(
        distance(a.point, b.point) > maximum
        for a, b in pairwise([Needle(start, metric.point_at(start)), *grid])
    ):
        # An exact mathematical grid may be infeasible in binary64. One extra
        # balanced interval avoids splitting many isolated one-ULP overruns.
        if count >= remaining:
            raise LimitError("Hard maximum requires another interval")
        grid = _positions(metric, start, end, span / (count + 1), count + 1)
    return grid


def _positions(
    metric: PathMeasure, start: float, end: float, interval: float, count: int
) -> list[Needle]:
    grid = []
    for i in range(1, count + 1):
        s = end if i == count else start + i * interval
        if s <= (grid[-1].along if grid else start) or (i < count and s >= end):
            raise Conflict("NUMERICAL_PRECISION_LIMIT", "Arc positions cannot be distinguished")
        grid.append(Needle(s, metric.point_at(s)))
    return grid


def _refine(
    metric: PathMeasure,
    a: Needle,
    grid: list[Needle],
    tolerance: float,
    options: RunningOptions,
    remaining: int,
) -> list[Needle]:
    result = [a]
    maximum = options.maximum_stitch_length_mm
    count = len(grid)
    for end in grid:
        stack = [(end, 0)]
        while stack:
            b, depth = stack.pop()
            a = result[-1]
            error, split = _check(metric, a, b)
            length = distance(a.point, b.point)
            if error > tolerance and not options.adaptive_sampling:
                raise Conflict(
                    "CURVE_TOLERANCE_CONFLICT",
                    "Uniform chord exceeds deviation",
                    measured=error,
                    constraint=tolerance,
                )
            if length and (maximum is None or length <= maximum) and error <= tolerance:
                result.append(b)
                continue
            if count >= remaining:
                raise LimitError("Refinement exceeds the available stitch count")
            if depth >= MAX_DEPTH:
                raise Conflict("NUMERICAL_PRECISION_LIMIT", "Refinement depth exhausted")
            span = b.along - a.along
            if error <= tolerance or not 0.1 * span <= split - a.along <= 0.9 * span:
                split = a.along + span / 2
            if not a.along < split < b.along:
                raise Conflict("NUMERICAL_PRECISION_LIMIT", "Cannot subdivide this interval")
            middle = Needle(split, metric.point_at(split))
            if middle.point in (a.point, b.point) and error == 0:
                raise Conflict(
                    "NUMERICAL_PRECISION_LIMIT", "Indistinguishable needle positions"
                )
            stack.extend(((b, depth + 1), (middle, depth + 1)))
            count += 1
    return result


def _adjust(
    metric: PathMeasure,
    section: list[Needle],
    tolerance: float,
    target: float,
    options: RunningOptions,
) -> list[Needle]:
    # Two disjoint-pair passes keep vertex scans bounded even on dense inputs.
    minimum = options.minimum_stitch_length_mm
    maximum = options.maximum_stitch_length_mm or target
    for offset in (0, 1):
        adjusted = section[: offset + 1]
        i = offset
        while i + 2 < len(section):
            a, mid, b = section[i : i + 3]
            lengths = distance(a.point, mid.point), distance(mid.point, b.point)
            can_merge = not metric.closed or b.along - a.along < metric.length / 2
            if min(lengths) < minimum:
                merged = distance(a.point, b.point)
                if (
                    can_merge
                    and minimum <= merged <= maximum
                    and _check(metric, a, b)[0] <= tolerance
                ):
                    adjusted.append(b)
                    i += 2
                    continue
                s = a.along + (b.along - a.along) / 2
                q = Needle(s, metric.point_at(s))
                new = distance(a.point, q.point), distance(q.point, b.point)
                if (
                    min(new) > min(lengths)
                    and max(new) <= maximum
                    and _check(metric, a, q)[0] <= tolerance
                    and _check(metric, q, b)[0] <= tolerance
                ):
                    mid = q
            adjusted.extend((mid, b))
            i += 2
        adjusted.extend(section[i + 1 :])
        section = adjusted
    return section


def sample(
    traversal: Traversal, target: float, options: RunningOptions, repeat: int
) -> tuple[list[Needle], float]:
    metric = traversal.measure
    capacity = options.maximum_generated_stitches // repeat
    tolerance = options.maximum_curve_deviation_mm - traversal.flattening_mm
    anchors = [0.0]
    if options.preserve_corners:
        anchors.extend(s for s in traversal.corners if s > 0)
    anchors.append(metric.length)
    if len(anchors) - 1 > capacity:
        raise LimitError("Mandatory anchors exceed the available stitch count")
    needles = [Needle(0, metric.points[0])]
    for start, end in pairwise(anchors):
        remaining = capacity - len(needles) + 1
        grid = _grid(metric, start, end, target, remaining, options)
        section = _refine(metric, needles[-1], grid, tolerance, options, remaining)
        if options.redistribute_short_stitches and options.minimum_stitch_length_mm:
            section = _adjust(metric, section, tolerance, target, options)
        needles.extend(section[1:])
    # Recheck every final chord after redistribution, in traversal order.
    peak = max(_check(metric, a, b)[0] for a, b in pairwise(needles))
    if peak > tolerance:
        raise Conflict(
            "CURVE_TOLERANCE_CONFLICT",
            "Final deviation exceeds budget",
            measured=peak,
            constraint=tolerance,
        )
    return needles, peak + traversal.flattening_mm
