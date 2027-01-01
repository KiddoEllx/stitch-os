"""Settings and lane sewing shared by the Satin and Tatami underlay passes."""

from collections.abc import Callable
from itertools import pairwise
from math import ceil

from app.domain.geometry import Point2D, Polyline
from app.domain.parameters import (
    RunningStitchParameters,
    Underlay,
    UnderlayLayer,
    UnderlayType,
)
from app.engines import running_stitch
from app.geometry import LimitError
from app.geometry import _geos as geo
from app.geometry.primitives import distance, lerp

# A layer without its own inset uses this. Saved plans depend on it, so never change it.
DEFAULT_INSET_MM = 0.5
# A straight stitch may cut this far inside the inset on a curve. Penetrations never do.
CHORD_TOLERANCE_MM = 0.05
# Below one DST step the two sides of a shape are no longer distinct.
MINIMUM_ROOM_MM = 0.1
PREFERRED_MINIMUM_MM = 0.3
# Shorter stitches can round to a single 0.1 mm DST position on both axes.
MINIMUM_STITCH_MM = 0.15


class Unfit(ValueError):
    """The lane cannot be sewn. The message is a complete sentence for the user."""


def has_underlay(underlay: Underlay) -> bool:
    return any(layer.kind != UnderlayType.NONE for layer in underlay.layers)


def inset_of(layer: UnderlayLayer) -> float:
    return DEFAULT_INSET_MM if layer.inset_mm is None else layer.inset_mm


def chord_tolerance(inset: float) -> float:
    return min(CHORD_TOLERANCE_MM, inset / 2)


def sew_lane(
    points: list[Point2D],
    closed: bool,
    limit: float,
    tolerance: float,
    clear: Callable[[geo.sh.Geometry], bool],
    shape: str,
    budget: int = 100_000,
) -> list[Point2D]:
    """Follow a lane with the running engine's arc spacing and corner anchors."""
    needles = _follow(points, closed, limit, tolerance, clear, shape, budget)
    if not too_short(needles):
        return needles
    # Tiny lane steps can turn sharply and become mandatory corners. Merge them only
    # here, so that lanes without this defect keep the plans in saved files. A corner
    # may fit only when approached from one of the two directions.
    for lane in (_merge(points), _merge(points[::-1])[::-1]):
        try:
            needles = _follow(lane, closed, limit, tolerance, clear, shape, budget)
        except Unfit:
            continue
        if not too_short(needles):
            return needles
    raise Unfit(f"It cannot follow this {shape} without stitches too short to sew")


def _follow(
    points: list[Point2D],
    closed: bool,
    limit: float,
    tolerance: float,
    clear: Callable[[geo.sh.Geometry], bool],
    shape: str,
    budget: int,
) -> list[Point2D]:
    kept = points[:1]
    for p in points[1:]:
        if not p.coincides(kept[-1]):
            kept.append(p)
    if closed and kept[-1].coincides(kept[0]):
        kept.pop()
    if len(kept) < (3 if closed else 2):
        raise Unfit(f"This {shape} is too small for stitches that can be sewn")
    result = running_stitch.generate(
        Polyline(points=tuple(kept), closed=closed),
        RunningStitchParameters(stitch_length_mm=limit),
        options=running_stitch.RunningOptions(
            minimum_stitch_length_mm=min(PREFERRED_MINIMUM_MM, limit),
            maximum_stitch_length_mm=limit,
            maximum_curve_deviation_mm=tolerance,
            maximum_generated_stitches=budget,
        ),
    )
    if result.initial_position is None or not result.commands:
        issue = result.diagnostics[0]
        if issue.code == "GENERATION_LIMIT_EXCEEDED":
            raise LimitError("Increase the underlay stitch length")
        raise Unfit(issue.message)
    needles = [result.initial_position, *(c.target for c in result.commands)]
    lines = geo.sh.linestrings([[geo.xy(a), geo.xy(b)] for a, b in pairwise(needles)])
    if not clear(lines):
        raise Unfit(f"It cannot follow this {shape} inside the inset")
    return needles


def too_short(needles: list[Point2D]) -> bool:
    return any(distance(a, b) < MINIMUM_STITCH_MM for a, b in pairwise(needles))


def _merge(points: list[Point2D]) -> list[Point2D]:
    """Drop lane points closer than one usable stitch. Both ends stay in place."""
    kept = points[:1]
    for p in points[1:-1]:
        if distance(p, kept[-1]) >= MINIMUM_STITCH_MM:
            kept.append(p)
    while len(kept) > 1 and distance(kept[-1], points[-1]) < MINIMUM_STITCH_MM:
        kept.pop()
    return [*kept, points[-1]]


def divide(a: Point2D, b: Point2D, limit: float) -> list[Point2D]:
    """Equal stitches from a to b without a. None exceeds the limit."""
    length = distance(a, b)
    count = max(1, ceil(length / limit))
    for n in (count, count + 1):
        points = [*(lerp(a, b, i / n) for i in range(1, n)), b]
        if all(distance(p, q) <= limit for p, q in pairwise([a, *points])):
            break
    return points
