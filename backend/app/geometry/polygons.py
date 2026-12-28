"""Region measurements, predicates, constructive operations and offsets."""

from collections.abc import Sequence
from dataclasses import dataclass
from enum import StrEnum
from itertools import pairwise
from math import fsum

from app.domain.geometry import Path, Point2D, PolygonGeometry, Polyline

from . import _geos as _g
from ._geos import Regions, guarded
from .paths import flatten
from .precision import (
    DEFAULT_DEVIATION_MM,
    MAX_POINTS,
    GeometryError,
    LimitError,
    finite,
    limit,
    positive,
)


class Location(StrEnum):
    INSIDE = "INSIDE"
    OUTSIDE = "OUTSIDE"
    BOUNDARY = "BOUNDARY"


class Winding(StrEnum):
    CCW = "CCW"
    CW = "CW"
    DEGENERATE = "DEGENERATE"


class Operation(StrEnum):
    UNION = "UNION"
    INTERSECTION = "INTERSECTION"
    DIFFERENCE = "DIFFERENCE"
    SYMMETRIC_DIFFERENCE = "SYMMETRIC_DIFFERENCE"


class Join(StrEnum):
    ROUND = "ROUND"
    MITER = "MITER"
    BEVEL = "BEVEL"


@dataclass(frozen=True, slots=True)
class Diagnostic:
    code: str
    location: str
    message: str


def signed_area(ring: Path, tolerance_mm: float = DEFAULT_DEVIATION_MM) -> float:
    if not ring.closed:
        raise GeometryError("area requires a closed ring")
    vertices = _g.coords(ring, tolerance_mm)
    x0, y0 = vertices[0]
    return finite(
        fsum((x - x0) * (v - y0) - (u - x0) * (y - y0) for (x, y), (u, v) in pairwise(vertices))
        / 2,
        "signed area",
    )


def winding(ring: Path, tolerance_mm: float = DEFAULT_DEVIATION_MM) -> Winding:
    value = signed_area(ring, tolerance_mm)
    if value == 0:
        return Winding.DEGENERATE
    return Winding.CCW if value > 0 else Winding.CW


@guarded
def validate_polygon(
    region: PolygonGeometry, tolerance_mm: float = DEFAULT_DEVIATION_MM
) -> tuple[Diagnostic, ...]:
    shape = _g.polygon(region, tolerance_mm, check=False)
    issues = []
    for i, ring in enumerate((shape.exterior, *shape.interiors)):
        label = "exterior" if not i else f"holes[{i - 1}]"
        if not ring.is_simple:
            issues.append(Diagnostic("self_intersection", label, "ring is not simple"))
        if _g.sh.Polygon(ring).area == 0:
            issues.append(Diagnostic("zero_area", label, "zero algebraic ring area"))
    if not shape.is_valid:
        issues.append(Diagnostic("invalid_topology", "polygon", _g.sh.is_valid_reason(shape)))
    return tuple(issues)


@guarded
def normalize_rings(
    region: PolygonGeometry, tolerance_mm: float = DEFAULT_DEVIATION_MM
) -> PolygonGeometry:
    return _g.regions(_g.polygon(region, tolerance_mm))[0]


@guarded
def area(group: Regions, tolerance_mm: float = DEFAULT_DEVIATION_MM) -> float:
    return finite(_g.union(group, tolerance_mm).area, "area")


@guarded
def perimeter(group: Regions, tolerance_mm: float = DEFAULT_DEVIATION_MM) -> float:
    return finite(_g.union(group, tolerance_mm).length, "perimeter")


@guarded
def centroid(group: Regions, tolerance_mm: float = DEFAULT_DEVIATION_MM) -> Point2D:
    center = _g.union(group, tolerance_mm).centroid
    if center.is_empty:
        raise GeometryError("empty region has no centroid")
    return _g.point(center.coords[0])


@guarded
def classify(
    p: Point2D, group: Regions, tolerance_mm: float = DEFAULT_DEVIATION_MM
) -> Location:
    region = _g.union(group, tolerance_mm)
    test = _g.sh.Point(_g.xy(p))
    if region.contains(test):
        return Location.INSIDE
    return Location.BOUNDARY if region.covers(test) else Location.OUTSIDE


@guarded
def contains(
    outer: Regions, inner: Regions, tolerance_mm: float = DEFAULT_DEVIATION_MM
) -> bool:
    return _g.union(outer, tolerance_mm).covers(_g.union(inner, tolerance_mm))


@guarded
def intersects(a: Regions, b: Regions, tolerance_mm: float = DEFAULT_DEVIATION_MM) -> bool:
    return _g.union(a, tolerance_mm).intersects(_g.union(b, tolerance_mm))


@guarded
def boolean(
    operation: Operation,
    operands: Sequence[PolygonGeometry],
    *,
    tolerance_mm: float = DEFAULT_DEVIATION_MM,
) -> tuple[PolygonGeometry, ...]:
    op = Operation(operation)
    positive(tolerance_mm)
    if not operands:
        return ()
    if op == Operation.UNION:
        return _g.regions(_g.union(operands, tolerance_mm))
    if op == Operation.SYMMETRIC_DIFFERENCE:
        result = _g.polygon(operands[0], tolerance_mm)
        for other in operands[1:]:
            result = result.symmetric_difference(_g.polygon(other, tolerance_mm))
        return _g.regions(result)
    result = _g.polygon(operands[0], tolerance_mm)
    if op == Operation.DIFFERENCE:
        return _g.regions(result.difference(_g.union(operands[1:], tolerance_mm)))
    for other in operands[1:]:
        result = result.intersection(_g.polygon(other, tolerance_mm))
    return _g.regions(result)


def _style(join: Join, miter_limit: float, quadrant_segments: int, vertices: int) -> str:
    positive(miter_limit, "miter_limit")
    limit(quadrant_segments, 4096, "quadrant_segments")
    mode = Join(join)
    if mode == Join.ROUND and vertices * (4 * quadrant_segments + 1) > MAX_POINTS * 4:
        raise LimitError("round join expansion exceeds work budget")
    return "mitre" if mode == Join.MITER else mode.value.lower()


@guarded
def offset(
    group: Regions,
    distance_mm: float,
    *,
    join: Join = Join.ROUND,
    miter_limit: float = 5,
    quadrant_segments: int = 16,
    tolerance_mm: float = DEFAULT_DEVIATION_MM,
) -> tuple[PolygonGeometry, ...]:
    amount = finite(distance_mm, "offset")
    shape = _g.union(group, tolerance_mm)
    style = _style(join, miter_limit, quadrant_segments, int(_g.sh.get_num_coordinates(shape)))
    if amount == 0:
        return _g.regions(shape)
    result = _g.sh.buffer(
        shape, amount, quad_segs=quadrant_segments, join_style=style, mitre_limit=miter_limit
    )
    return _g.regions(result)


@guarded
def parallel_offset(
    path: Path,
    distance_mm: float,
    *,
    join: Join = Join.ROUND,
    miter_limit: float = 5,
    quadrant_segments: int = 16,
    tolerance_mm: float = DEFAULT_DEVIATION_MM,
) -> tuple[Polyline, ...]:
    """Positive goes left of traversal, including on a closed ring."""
    amount = finite(distance_mm, "offset")
    if path.closed:
        ring = flatten(path, tolerance_mm)
        sign = -1 if winding(ring) == Winding.CCW else 1
        result = offset(
            PolygonGeometry(exterior=ring),
            amount * sign,
            join=join,
            miter_limit=miter_limit,
            quadrant_segments=quadrant_segments,
            tolerance_mm=tolerance_mm,
        )
        return tuple(r for region in result for r in (region.exterior, *region.holes))
    values = _g.coords(path, tolerance_mm)
    style = _style(join, miter_limit, quadrant_segments, len(values))
    line = _g.sh.LineString(values)
    shifted = _g.sh.offset_curve(
        line, amount, quad_segs=quadrant_segments, join_style=style, mitre_limit=miter_limit
    )
    fragments = sorted(tuple(piece.coords) for piece in _g.parts(shifted))
    return tuple(_g.polyline(f[:-1] if f[0] == f[-1] else f, f[0] == f[-1]) for f in fragments)
