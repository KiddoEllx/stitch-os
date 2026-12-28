"""Parallel, uniformly spaced sections of a closed planar region."""

from dataclasses import dataclass
from math import ceil, floor, inf, isfinite, nextafter, ulp

from app.domain.geometry import LineSegment, Point2D

from . import _geos as _g
from ._geos import Regions, guarded
from .precision import (
    DEFAULT_DEVIATION_MM,
    MAX_POINTS,
    MAX_SCANLINES,
    AccuracyError,
    LimitError,
    finite,
    limit,
    positive,
)
from .primitives import (
    ORIGIN,
    add,
    axis,
    distance,
    dot,
    lerp,
    multiply,
    perpendicular,
    subtract,
)


@dataclass(frozen=True, slots=True)
class Scanline:
    index: int
    offset_mm: float
    segments: tuple[LineSegment, ...]


def _covered(region: _g.sh.Geometry, a: Point2D, b: Point2D) -> LineSegment:
    # GEOS intersections rounded to binary64 can fall just outside a slanted
    # boundary. Check the whole segment, moving endpoints inward only by ULPs.
    gap = distance(a, b)
    unit = max(ulp(x) for x in (a.x, a.y, b.x, b.y))
    for factor in (0, 2, 8, 32, 128, 512):
        if gap == 0 or factor * unit >= gap / 2:
            break
        t = factor * unit / gap
        p, q = lerp(a, b, t), lerp(b, a, t)
        if region.covers(_g.sh.LineString((_g.xy(p), _g.xy(q)))):
            if p.coincides(q):
                break
            return LineSegment(start=p, end=q)
    raise AccuracyError("scanline interval cannot be represented safely at this resolution")


@guarded
def clip(
    group: Regions,
    angle_deg: float,
    spacing_mm: float,
    *,
    origin: Point2D = ORIGIN,
    phase_mm: float = 0,
    max_lines: int = MAX_SCANLINES,
    max_intervals: int = MAX_POINTS // 2,
    tolerance_mm: float = DEFAULT_DEVIATION_MM,
) -> tuple[Scanline, ...]:
    spacing = positive(spacing_mm, "spacing_mm")
    phase = finite(phase_mm, "phase_mm")
    limit(max_lines, MAX_SCANLINES, "max_lines")
    limit(max_intervals, MAX_POINTS // 2, "max_intervals")
    u = axis(angle_deg)
    n = perpendicular(u)
    region = _g.union(group, tolerance_mm)
    return _clip_region(region, u, n, spacing, origin, phase, max_lines, max_intervals)


def _clip_region(
    region: _g.sh.Geometry,
    u: Point2D,
    n: Point2D,
    spacing: float,
    origin: Point2D,
    phase: float,
    max_lines: int,
    max_intervals: int,
) -> tuple[Scanline, ...]:
    if region.is_empty:
        return ()
    _g.sh.prepare(region)
    x0, y0, x1, y1 = region.bounds
    corners = [subtract(Point2D(x=x, y=y), origin) for x in (x0, x1) for y in (y0, y1)]
    along = [dot(c, u) for c in corners]
    across = [dot(c, n) for c in corners]
    if n.x and n.y and isinstance(region, _g.sh.Polygon):
        # A thin rotated region can occupy only a few of its bounding box's rows.
        projected = [
            (x - origin.x) * n.x + (y - origin.y) * n.y for x, y in region.exterior.coords
        ]
        margin = 8 * max(ulp(v) for v in across)
        across = [
            max(min(across), min(projected) - margin),
            min(max(across), max(projected) + margin),
        ]
    lo = (min(across) - phase) / spacing
    hi = (max(across) - phase) / spacing
    if not isfinite(lo) or not isfinite(hi):
        raise LimitError("scanline range exceeds floating-point capacity")
    if hi - lo > max_lines + 1 or max(abs(lo), abs(hi)) >= 2**52:
        raise LimitError("scanline range too large, increase spacing or move the origin")
    first = ceil(nextafter(lo, -inf))
    last = floor(nextafter(hi, inf))
    if last - first + 1 > max_lines:
        raise LimitError("candidate scanline count exceeds max_lines")
    pad = max(x1 - x0, y1 - y0)
    start, end = min(along) - pad, max(along) + pad
    rows = []
    total = 0
    previous = None
    for index in range(first, last + 1):
        offset = finite(phase + index * spacing)
        base = add(origin, multiply(n, offset))
        if previous == base:
            raise AccuracyError("scanline spacing below coordinate resolution")
        previous = base
        probe = _g.sh.LineString([_g.xy(add(base, multiply(u, t))) for t in (start, end)])
        roundoff = 8 * max(ulp(v) for pair in probe.coords for v in pair)
        clipped = region.intersection(probe)
        intervals = []
        for part in _g.parts(clipped):
            if not isinstance(part, _g.sh.LineString) or part.length == 0:
                continue
            a, b = _g.point(part.coords[0]), _g.point(part.coords[-1])
            # A tangent vertex can round to a two-point contact. Never filter
            # a representable edge or a sub-schema feature above this ULP bound.
            if a.coincides(b) and distance(a, b) <= roundoff:
                continue
            if dot(subtract(b, a), u) < 0:
                a, b = b, a
            if total + len(intervals) >= max_intervals:
                raise LimitError("too many clipped intervals")
            intervals.append(_covered(region, a, b))
        if intervals:
            total += len(intervals)
            intervals.sort(key=lambda s: dot(subtract(s.start, origin), u))
            rows.append(Scanline(index, offset, tuple(intervals)))
    return tuple(rows)
