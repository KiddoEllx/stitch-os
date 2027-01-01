"""Validate source topology and clip each effective component on a shared grid."""

from collections import defaultdict
from dataclasses import dataclass
from math import fsum

from app.domain.geometry import (
    BoundingBox,
    LineSegment,
    Point2D,
    PolygonGeometry,
    Polyline,
    VectorPath,
)
from app.domain.parameters import TatamiFillParameters
from app.engines.running_stitch.models import Conflict, Severity
from app.geometry import LimitError, flatten
from app.geometry import _geos as geo
from app.geometry.polygons import Join, offset
from app.geometry.precision import MAX_POINTS, MAX_SCANLINES, finite
from app.geometry.primitives import axis, dot, perpendicular, subtract
from app.geometry.scanlines import _clip_region

from .models import FillDiagnostic, FillRow, TatamiOptions

Areas = (
    PolygonGeometry
    | Polyline
    | VectorPath
    | tuple[PolygonGeometry, ...]
    | list[PolygonGeometry]
)
Intervals = dict[int, list[tuple[int, LineSegment]]]


@dataclass(frozen=True, slots=True)
class Prepared:
    regions: tuple[PolygonGeometry, ...]
    shapes: list[geo.sh.Polygon]
    original_area: float
    effective_area: float
    original_bounds: BoundingBox
    effective_bounds: BoundingBox | None
    # The regions as drawn, before compensation.
    sources: tuple[PolygonGeometry, ...]
    source_shapes: list[geo.sh.Polygon]


def _bounds(shapes: list[geo.sh.Polygon]) -> BoundingBox:
    x, y, u, v = geo.sh.total_bounds(shapes)
    return BoundingBox(min_x=x, min_y=y, max_x=u, max_y=v)


def _linear(source: Areas, tolerance: float) -> tuple[PolygonGeometry, ...]:
    if isinstance(source, (Polyline, VectorPath)):
        if not source.closed:
            raise Conflict("INVALID_FILL_GEOMETRY", "Supply an explicitly closed boundary")
        source = PolygonGeometry(exterior=source)
    if isinstance(source, PolygonGeometry):
        source = (source,)
    if not isinstance(source, (tuple, list)) or not source:
        raise Conflict("INVALID_FILL_GEOMETRY", "Supply one or more polygon regions")
    if len(source) > MAX_POINTS // 3:
        raise LimitError("Too many fill regions for the vertex budget")
    budget = MAX_POINTS
    result = []
    for item in source:
        if not isinstance(item, PolygonGeometry):
            raise Conflict("INVALID_FILL_GEOMETRY", "Expected a polygon in the collection")
        shape = PolygonGeometry.model_validate(item)
        rings = []
        for path in (shape.exterior, *shape.holes):
            line = flatten(path, tolerance)
            budget -= len(line.points)
            if budget < 0:
                raise LimitError("Fill boundaries exceed the combined vertex limit")
            rings.append(line)
        result.append(PolygonGeometry(exterior=rings[0], holes=tuple(rings[1:])))
    return tuple(result)


@geo.guarded
def prepare(
    source: Areas,
    p: TatamiFillParameters,
    opts: TatamiOptions,
    issues: list[FillDiagnostic],
    obj: str | None,
) -> Prepared:
    tol = opts.maximum_curve_deviation_mm
    regions = _linear(source, tol)
    shapes = []
    for i, region in enumerate(regions):
        shape = geo.polygon(region, tol, check=False)
        if not shape.is_valid or not shape.area:
            hole = region.holes and geo.sh.Polygon(shape.exterior).is_valid
            raise Conflict(
                "INVALID_HOLE" if hole else "INVALID_FILL_GEOMETRY",
                f"Correct region {i} topology. {geo.sh.is_valid_reason(shape)}",
            )
        shapes.append(shape)
    if len(shapes) > 1:
        tree = geo.sh.STRtree(shapes)
        for i, shape in enumerate(shapes):
            if len(tree.query(shape, predicate="intersects")) > 1:
                raise Conflict(
                    "INVALID_FILL_GEOMETRY",
                    f"Region {i} touches or overlaps another. Separate or union them",
                )
    area = finite(fsum(s.area for s in shapes))
    bounds = _bounds(shapes)
    if not p.pull_compensation_mm:
        return Prepared(regions, shapes, area, area, bounds, bounds, regions, shapes)

    adjusted = offset(regions, p.pull_compensation_mm, join=Join.MITER, tolerance_mm=tol)
    effective = [geo.polygon(r, tol) for r in adjusted]
    changed = finite(fsum(s.area for s in effective))
    index = geo.sh.STRtree(effective)
    for i, shape in enumerate(shapes):
        hits = index.query(shape, predicate="intersects")
        if not len(hits):
            issues.append(
                FillDiagnostic(
                    "COMPENSATION_COLLAPSE",
                    Severity.WARNING,
                    "Source region disappeared. Reduce inward compensation",
                    obj,
                    region_id=i,
                )
            )
        elif len(hits) > 1:
            issues.append(
                FillDiagnostic(
                    "COMPENSATION_TOPOLOGY_CHANGE",
                    Severity.WARNING,
                    "Source region split into multiple components",
                    obj,
                    region_id=i,
                )
            )
    before = sum(len(r.holes) for r in regions)
    after = sum(len(r.holes) for r in adjusted)
    if before and p.pull_compensation_mm > 0:
        surviving = geo.sh.STRtree([geo.sh.Polygon(h) for s in effective for h in s.interiors])
        for i, shape in enumerate(shapes):
            for j, hole in enumerate(shape.interiors):
                if not len(surviving.query(geo.sh.Polygon(hole), predicate="intersects")):
                    issues.append(
                        FillDiagnostic(
                            "COMPENSATION_COLLAPSE",
                            Severity.WARNING,
                            f"Hole {j} closed. Review outward compensation",
                            obj,
                            region_id=i,
                        )
                    )
    if before != after or (p.pull_compensation_mm > 0 and len(regions) != len(adjusted)):
        issues.append(
            FillDiagnostic(
                "COMPENSATION_TOPOLOGY_CHANGE",
                Severity.WARNING,
                f"Regions {len(regions)} to {len(adjusted)}, holes {before} to {after}",
                obj,
            )
        )
    if abs(changed - area) > area * 0.1:
        issues.append(
            FillDiagnostic(
                "COMPENSATION_AREA_CHANGE",
                Severity.WARNING,
                "Area changed by more than 10%. Review compensation",
                obj,
            )
        )
    return Prepared(
        adjusted,
        effective,
        area,
        changed,
        bounds,
        _bounds(effective) if effective else None,
        regions,
        shapes,
    )


@geo.guarded
def intervals(
    prepared: Prepared,
    p: TatamiFillParameters,
    opts: TatamiOptions,
    issues: list[FillDiagnostic],
    obj: str | None,
) -> Intervals:
    direction = axis(p.angle_deg)
    normal = perpendicular(direction)
    remaining = min(opts.maximum_generated_fragments, opts.maximum_generated_stitches)
    phase = opts.row_phase_mm
    assert phase is not None
    rows: Intervals = defaultdict(list)
    for i, shape in enumerate(prepared.shapes):
        clipped = _clip_region(
            shape,
            direction,
            normal,
            p.row_spacing_mm,
            opts.origin,
            phase,
            # The two extreme probes can be isolated tangent points.
            min(MAX_SCANLINES, opts.maximum_generated_rows + 2, remaining + 2),
            remaining,
        )
        if not clipped:
            issues.append(
                FillDiagnostic(
                    "UNREPRESENTED_REGION",
                    Severity.WARNING,
                    "No scanline intersects this region. Adjust phase or spacing",
                    obj,
                    region_id=i,
                )
            )
        for row in clipped:
            if row.index not in rows and len(rows) >= opts.maximum_generated_rows:
                raise LimitError("Generated row count exceeds limit")
            remaining -= len(row.segments)
            rows[row.index].extend((i, segment) for segment in row.segments)
    for parts in rows.values():
        parts.sort(key=lambda part: dot(subtract(part[1].start, opts.origin), direction))
    return rows


@geo.guarded
def check_fragment(shape: geo.sh.Polygon, points: list[Point2D]) -> None:
    # Includes every represented chord, even where interpolation rounded near a hole.
    if not shape.covers(geo.sh.LineString([geo.xy(q) for q in points])):
        raise Conflict("STITCH_OUTSIDE_REGION", "Movement leaves the region. Review row phase")


@geo.guarded
def crowding(rows: list[FillRow], minimum: float, obj: str | None) -> FillDiagnostic | None:
    """Find the first pair of close endpoints on different fragments."""
    if not minimum:
        return None
    fragments = [f for row in rows for f in row.fragments]
    if len(fragments) < 2:
        return None
    points = [
        geo.sh.Point(geo.xy(q))
        for f in fragments
        for q in (f.initial_position, f.final_position)
    ]
    index = geo.sh.STRtree(points)
    for i, point in enumerate(points):
        for j in sorted(index.query(point, predicate="dwithin", distance=minimum)):
            if j // 2 >= i // 2:
                continue
            gap = point.distance(points[j])
            if gap < minimum:
                f = fragments[i // 2]
                return FillDiagnostic(
                    "EXCESSIVE_DENSITY",
                    Severity.WARNING,
                    "Close boundary penetrations. Review pitch or inset",
                    obj,
                    measured_mm=gap,
                    constraint_mm=minimum,
                    region_id=f.region_id,
                    row_id=f.row_id,
                    interval_id=f.interval_id,
                )
    return None
