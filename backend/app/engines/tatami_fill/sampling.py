"""Longitudinal sampling, always in increasing geometric order before traversal."""

from itertools import pairwise
from math import ceil, floor, isfinite, ulp

from app.domain.geometry import LineSegment, Point2D
from app.domain.parameters import TatamiFillParameters
from app.engines.running_stitch.models import Conflict
from app.geometry import AccuracyError, LimitError
from app.geometry.primitives import distance, dot, subtract

from .models import TatamiOptions


def stagger_mm(p: TatamiFillParameters, row: int) -> float:
    if not p.stagger:
        return 0.0
    numerator, denominator = p.stagger.offset_fraction.as_integer_ratio()
    step = row % p.stagger.cycle_rows
    return (step * numerator % denominator) / denominator * p.stitch_length_mm


def _grid(span: float, u: float, pitch: float, phase: float, budget: int) -> list[float]:
    first = (u - phase) / pitch
    last = (u + span - phase) / pitch
    if max(abs(first), abs(last)) >= 2**52:
        raise AccuracyError("Move the grid origin closer to the design")
    lo, hi = floor(first) + 1, ceil(last)
    noise = 8 * max(ulp(u), ulp(u + span), ulp(span), ulp(phase))
    if noise >= min(span, pitch) / 2:
        raise AccuracyError("Insufficient resolution for the longitudinal grid")
    interior = []
    for i in range(lo, hi):
        x = phase + i * pitch - u
        if noise < x < span - noise:
            if len(interior) + 1 >= budget:
                raise LimitError("Longitudinal grid exceeds command limit")
            interior.append(x)
    return [0.0, *interior, span]


def _adjust(xs: list[float], minimum: float, maximum: float) -> int:
    # Regular grids can only have short residuals at the two boundaries.
    changed = 0
    for left in (True, False):
        if len(xs) < 3:
            break
        a, b, c = xs[:3] if left else xs[-3:]
        if (b - a if left else c - b) >= minimum:
            continue
        i = 1 if left else -2
        if c - a <= maximum:
            del xs[i]
            changed += 1
        elif min(b - a, c - b) < (c - a) / 2:
            xs[i] = a + (c - a) / 2
            changed += 2
    return changed


def sample(
    segment: LineSegment,
    direction: Point2D,
    phase: float,
    p: TatamiFillParameters,
    opts: TatamiOptions,
    budget: int,
) -> tuple[list[Point2D], int]:
    a, b = segment.start, segment.end
    length = distance(a, b)
    inset = opts.edge_inset_mm
    span = length - 2 * inset
    if span <= 0:
        raise Conflict(
            "SHORT_FILL_INTERVAL",
            "Reduce edge inset to preserve the interval",
            measured=length,
            constraint=2 * inset,
        )
    pitch = p.stitch_length_mm
    ratio = span / pitch
    if not isfinite(ratio) or ratio > budget + 1 or budget < 1:
        raise LimitError("Stitch count exceeds command budget")
    maximum = opts.maximum_stitch_length_mm
    minimum = opts.minimum_preferred_stitch_length_mm
    balanced = opts.distribution_mode == "BALANCED"
    adjusted = 0

    def even(n: int) -> list[float]:
        if n > budget:
            raise LimitError("Balanced interval exceeds command limit")
        return [i * (span / n) for i in range(n)] + [span]

    if balanced:
        count = max(
            1, round(ratio) if abs(ratio - round(ratio)) <= 8 * ulp(ratio) else ceil(ratio)
        )
        if (
            opts.short_stitch_control_enabled
            and count > 1
            and span / count < minimum
            and maximum is not None
            and span / (count - 1) <= maximum
        ):
            count -= 1
            adjusted = count
        xs = even(count)
    else:
        u = (
            dot(subtract(a, opts.origin), direction) + inset
            if opts.distribution_mode == "GLOBAL_STAGGER_GRID"
            else 0.0
        )
        xs = _grid(span, u, pitch, phase, budget)
        if opts.short_stitch_control_enabled and minimum:
            adjusted = _adjust(xs, minimum, maximum or pitch)

    dx, dy = (b.x - a.x) / length, (b.y - a.y) / length

    def point(x: float) -> Point2D:
        if not inset:
            if x == 0:
                return a
            if x == span:
                return b
        return Point2D(x=a.x + dx * (inset + x), y=a.y + dy * (inset + x))

    points = [point(x) for x in xs]
    if maximum is not None and any(distance(s, t) > maximum for s, t in pairwise(points)):
        # The exact pitch can exceed a strict cap after binary64 coordinate subtraction.
        # Keep the grid by taking roundoff from a residual where possible.
        step = maximum - 8 * max(ulp(v) for v in (a.x, a.y, b.x, b.y, length))
        if step * (len(xs) - 1) >= span:
            for i in range(1, len(xs) - 1):
                xs[i] = max(span - (len(xs) - 1 - i) * step, min(xs[i], xs[i - 1] + step))
        else:
            xs = even(len(xs))
        previous = points
        points = [point(x) for x in xs]
        if len(previous) != len(points) or adjusted:
            adjusted = len(points) - 1
        else:
            adjusted = sum(
                old != new
                for old, new in zip(pairwise(previous), pairwise(points), strict=True)
            )
    return points, min(adjusted, len(points) - 1)
