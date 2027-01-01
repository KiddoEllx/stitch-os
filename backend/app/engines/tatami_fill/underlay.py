"""Edge run and sparse fill underlay, inset from the boundary before compensation."""

from collections.abc import Callable, Iterator
from math import ceil

from app.domain.geometry import Point2D
from app.domain.parameters import TatamiFillParameters, UnderlayLayer, UnderlayType
from app.domain.plan import Stitch
from app.engines.running_stitch.models import Conflict, Severity
from app.engines.underlay import (
    MINIMUM_ROOM_MM,
    MINIMUM_STITCH_MM,
    Unfit,
    chord_tolerance,
    divide,
    inset_of,
    sew_lane,
    too_short,
)
from app.geometry import GeometryError, LimitError
from app.geometry import _geos as geo
from app.geometry.precision import MAX_SCANLINES
from app.geometry.primitives import ORIGIN, axis, distance, dot, perpendicular
from app.geometry.scanlines import _clip_region

from .models import FillDiagnostic, FillRow, TatamiOptions, UnderlayFragment
from .preparation import Prepared

NAMES = {UnderlayType.EDGE_RUN: "Edge run", UnderlayType.TATAMI: "Fill"}
_PRECISION_MM = 1e-7
_ROUNDOFF = 1e-9
_MITRE_LIMIT = 5
# Bounds the clipping work. Stitches are counted once they are sewn.
MAX_INTERVALS = 100_000
# GEOS simplifies a boundary by up to this fraction of the offset.
_BUFFER_ERROR = 0.01
# Smaller places out of reach of every row are corners and tips, not worth a warning.
_BARE_AREA_MM2 = 1.0
# Bounds the work for insets far below the row spacing.
_MAX_REACH_STEPS = 8

Clear = Callable[[geo.sh.Geometry], bool]
Ends = tuple[Point2D, Point2D]


def check_layers(p: TatamiFillParameters, options: TatamiOptions) -> None:
    maximum = options.maximum_stitch_length_mm
    for layer in p.underlay.layers:
        if layer.kind == UnderlayType.NONE:
            continue
        if layer.kind not in NAMES:
            name = layer.kind.replace("_", " ").capitalize()
            raise Conflict(
                "UNSUPPORTED_UNDERLAY",
                f"{name} underlay is not available on Tatami. "
                "Choose Edge run, Fill, Edge run + Fill or None",
            )
        assert layer.stitch_length_mm is not None
        if maximum is not None and layer.stitch_length_mm > maximum:
            raise Conflict(
                "INVALID_STITCH_LENGTH",
                f"{NAMES[layer.kind]} underlay stitch length must be at most {maximum:g} mm",
                measured=layer.stitch_length_mm,
                constraint=maximum,
            )


def _shrink(shape: geo.sh.Geometry, amount: float) -> geo.sh.Geometry:
    result = shape.buffer(-amount, join_style="mitre", mitre_limit=_MITRE_LIMIT)
    # Long miters can cross each other. A zero buffer resolves them.
    return result if result.is_valid else result.buffer(0)


@geo.guarded
def _areas(source: geo.sh.Polygon, inset: float) -> list[geo.sh.Polygon]:
    """Usable parts inside the inset. Each has two distinct sides everywhere it counts."""
    boundary = source.boundary
    geo.sh.prepare(boundary)
    usable = [
        g
        for g in geo.parts(_shrink(source, inset))
        # GEOS can leave a fragment closer than requested where a shape barely fits.
        if not geo.sh.dwithin(boundary, g, inset * (1 - _BUFFER_ERROR))
        and not _shrink(g, MINIMUM_ROOM_MM / 2).is_empty
    ]
    return sorted(usable, key=lambda g: g.bounds)


def _rings(area: geo.sh.Polygon, position: Point2D | None) -> Iterator[list[Point2D]]:
    """Outer boundary and holes, nearest first, each from its vertex nearest the needle."""
    rings = [area.exterior, *area.interiors]
    while rings:
        index = 0
        if position is not None:
            index = int(geo.sh.distance(geo.sh.Point(geo.xy(position)), rings).argmin())
        points = [geo.point(c) for c in rings.pop(index).coords[:-1]]
        if position is not None:
            start = min(range(len(points)), key=lambda i: distance(points[i], position))
            points = points[start:] + points[:start]
        position = points[0]
        yield [*points, points[0]]


def _sewable(a: Point2D, b: Point2D, limit: float) -> bool:
    """Whether equal stitches within the limit are all long enough."""
    length = distance(a, b)
    return length >= MINIMUM_STITCH_MM * max(1, ceil(length / limit))


def _rows(
    area: geo.sh.Polygon, angle: float, spacing: float, limit: float
) -> dict[int, list[Ends]]:
    """Parallel intervals at the exact spacing, centered on this area."""
    direction = axis(angle)
    normal = perpendicular(direction)
    across = [dot(geo.point(c), normal) for c in area.exterior.coords]
    low, span = min(across), max(across) - min(across)
    ratio = span / spacing
    if ratio > MAX_SCANLINES:
        raise LimitError("Increase the underlay row spacing")
    count = max(1, ceil(ratio - _ROUNDOFF))
    phase = low + (span - (count - 1) * spacing) / 2
    clipped = _clip_region(
        area,
        direction,
        normal,
        spacing,
        ORIGIN,
        phase,
        min(MAX_SCANLINES, count + 2),
        MAX_INTERVALS,
    )
    rows = {}
    for row in clipped:
        # A corner can leave an interval too short to sew.
        ends = [(s.start, s.end) for s in row.segments]
        ends = [(a, b) for a, b in ends if _sewable(a, b, limit)]
        if ends:
            rows[row.index] = ends
    return rows


def _chains(
    rows: dict[int, list[Ends]],
    position: Point2D | None,
    limit: float,
    clear: Clear,
    inside: Callable[[list[Point2D]], bool],
    room: int,
) -> Iterator[list[Point2D]]:
    """Sew row after row while the next one can be reached inside the inset."""

    def stitches(a: Point2D, b: Point2D) -> list[Point2D]:
        if distance(a, b) / limit > room:
            raise LimitError("Increase the underlay stitch length")
        return divide(a, b, limit)

    def connect(a: Point2D, b: Point2D) -> list[Point2D]:
        if not _sewable(a, b, limit) or not clear(geo.sh.LineString([geo.xy(a), geo.xy(b)])):
            return []
        points = stitches(a, b)
        return points if inside(points[:-1]) else []

    def ends(index: int, origin: Point2D | None) -> list[tuple[float, int, int]]:
        return [
            (distance(origin, p) if origin else 0.0, k, flip)
            for k, pair in enumerate(rows.get(index, ()))
            for flip, p in enumerate(pair)
        ]

    while rows:
        # Work inward from whichever outermost remaining row is closer.
        outer = ((next(iter(rows)), 1), (next(reversed(rows)), -1))
        (_, k, flip), index, step = min((min(ends(i, position)), i, step) for i, step in outer)
        chain = [rows[index][k][flip]]
        while True:
            position = rows[index].pop(k)[1 - flip]
            if not rows[index]:
                del rows[index]
            chain += stitches(chain[-1], position)
            index += step
            link: list[Point2D] = []
            for _, k, flip in sorted(ends(index, position)):
                link = connect(position, rows[index][k][flip])
                if link:
                    break
            if not link:
                break
            chain += link
            if len(chain) > room:
                raise LimitError("Underlay exceeds the stitch limit. Increase its settings")
        room -= len(chain) - 1
        yield chain


def _edges(
    area: geo.sh.Polygon,
    position: Point2D | None,
    limit: float,
    tolerance: float,
    clear: Clear,
    room: int,
) -> Iterator[list[Point2D]]:
    for ring in _rings(area, position):
        if room < 1:
            raise LimitError("Underlay exceeds the stitch limit. Increase its settings")
        points = sew_lane(ring, True, limit, tolerance, clear, "area", room)
        room -= len(points) - 1
        yield points


@geo.guarded
def _sew(
    rid: int,
    layer: UnderlayLayer,
    areas: list[geo.sh.Polygon],
    source: geo.sh.Polygon,
    angle: float,
    position: Point2D | None,
    room: int,
) -> list[UnderlayFragment]:
    """Sew one layer in every usable part of a region, or raise Unfit."""
    assert layer.stitch_length_mm is not None
    # Roundoff on an exact multiple must not add a stitch.
    limit = layer.stitch_length_mm * (1 + _ROUNDOFF)
    inset = inset_of(layer)
    tolerance = chord_tolerance(inset)
    allowed = _shrink(source, max(0.0, inset - tolerance - _PRECISION_MM))
    geo.sh.prepare(allowed)
    runs: list[UnderlayFragment] = []

    def clear(line: geo.sh.Geometry) -> bool:
        return bool(geo.sh.covers(allowed, line).all())

    def inside(points: list[Point2D]) -> bool:
        return all(
            source.boundary.distance(geo.sh.Point(geo.xy(q))) >= inset - _PRECISION_MM
            for q in points
        )

    for area in areas:
        if room < 1:
            raise LimitError("Underlay exceeds the stitch limit. Increase its settings")
        if layer.kind == UnderlayType.EDGE_RUN:
            lanes = _edges(area, position, limit, tolerance, clear, room)
        else:
            assert layer.spacing_mm is not None
            rows = _rows(area, angle, layer.spacing_mm, limit)
            lanes = _chains(rows, position, limit, clear, inside, room)
        for points in lanes:
            if too_short(points):
                raise Unfit("Its stitches would be too short to sew")
            # Positions this close are one needle hole, never a movement.
            if position is not None and points[0].coincides(position):
                points[0] = position
            position = points[-1]
            room -= len(points) - 1
            if room < 0:
                raise LimitError("Underlay exceeds the stitch limit. Increase its settings")
            commands = tuple(Stitch(target=q) for q in points[1:])
            runs.append(UnderlayFragment(rid, layer.kind, points[0], commands))
    if not runs:
        raise Unfit("No row has room for stitches long enough to sew")
    return runs


@geo.guarded
def _uncovered(source: geo.sh.Polygon, areas: list[geo.sh.Polygon], inset: float) -> bool:
    """Whether a part larger than the narrowest usable square is left without the layer."""
    reached = _shrink(geo.sh.MultiPolygon(areas), -inset - _PRECISION_MM)
    # Nearly coincident edges need a fixed grid to overlay reliably.
    rest = geo.sh.difference(source, reached, grid_size=_PRECISION_MM)
    return any(g.area > (2 * inset) ** 2 for g in geo.parts(rest))


def _partial(source: geo.sh.Polygon, areas: list[geo.sh.Polygon], inset: float) -> bool:
    try:
        return _uncovered(source, areas, inset)
    except GeometryError:
        # Only the hint is lost. The layer itself is valid.
        return False


@geo.guarded
def _unreached(
    areas: list[geo.sh.Polygon], runs: list[UnderlayFragment], spacing: float, inset: float
) -> bool:
    """Whether a usable part lies farther than one row spacing from everything sewn."""
    usable = geo.sh.MultiPolygon(areas)
    # Sides of a gap are at least two insets apart, so shorter steps never cross one.
    steps = ceil(min(_MAX_REACH_STEPS, spacing / (2 * inset)))
    step = spacing / steps
    paths = [
        geo.sh.LineString(
            [geo.xy(run.initial_position), *(geo.xy(c.target) for c in run.commands)]
        )
        for run in runs
    ]
    # GEOS can return an invalid buffer for several touching paths at once.
    reached = geo.sh.union_all(geo.sh.buffer(paths, step))
    for i in range(steps):
        if i:
            reached = reached.buffer(step)
        reached = geo.sh.intersection(reached, usable, grid_size=_PRECISION_MM)
    rest = geo.sh.difference(usable, reached, grid_size=_PRECISION_MM)
    return any(g.area > _BARE_AREA_MM2 for g in geo.parts(rest))


def _bare(
    areas: list[geo.sh.Polygon], runs: list[UnderlayFragment], spacing: float, inset: float
) -> bool:
    try:
        return _unreached(areas, runs, spacing, inset)
    except GeometryError:
        # Only the hint is lost. The layer itself is valid.
        return False


@geo.guarded
def generate_underlay(
    prepared: Prepared,
    rows: list[FillRow],
    p: TatamiFillParameters,
    options: TatamiOptions,
    budget: int,
    issues: list[FillDiagnostic],
    obj: str | None,
) -> tuple[UnderlayFragment, ...]:
    """Return every run in sewing order and warn about each layer that does not fit."""
    tree = geo.sh.STRtree(prepared.source_shapes)
    sewn = sorted({f.region_id for row in rows for f in row.fragments})
    # Underlay without top rows over it would stay visible.
    regions = {
        int(i) for rid in sewn for i in tree.query(prepared.shapes[rid], predicate="intersects")
    }
    # Sparse rows cross the top rows at a right angle.
    angle = (p.angle_deg + 90) % 360
    runs: list[UnderlayFragment] = []
    start = rows[0].fragments[0].initial_position

    def warn(code: str, message: str, rid: int, constraint: float) -> None:
        issues.append(
            FillDiagnostic(
                code,
                Severity.WARNING,
                message,
                obj,
                constraint_mm=constraint,
                region_id=rid,
            )
        )

    for rid in sorted(regions):
        source = prepared.source_shapes[rid]
        first = len(runs)
        fills = []
        for layer in p.underlay.layers:
            inset = inset_of(layer)
            name = NAMES[layer.kind]
            try:
                areas = _areas(source, inset)
                if not areas:
                    raise Unfit(f"The area is too small for a {inset:g} mm inset")
                position = runs[-1].commands[-1].target if runs else start
                added = _sew(rid, layer, areas, source, angle, position, budget)
                partial = _partial(source, areas, inset)
            except LimitError:
                raise
            except (Unfit, GeometryError) as exc:
                message = str(exc) if isinstance(exc, Unfit) else "Its geometry is too fine"
                warn("UNDERLAY_SKIPPED", f"{name} underlay left out. {message}", rid, inset)
                continue
            runs += added
            if layer.spacing_mm is not None:
                fills.append((areas, layer.spacing_mm, inset))
            budget -= sum(len(run.commands) for run in added)
            if partial:
                warn(
                    "UNDERLAY_PARTIAL",
                    f"{name} underlay leaves out parts narrower than about {2 * inset:g} mm",
                    rid,
                    inset,
                )
        # Checked last, because another layer can support what the rows miss.
        for areas, spacing, inset in fills:
            if _bare(areas, runs[first:], spacing, inset):
                warn(
                    "UNDERLAY_PARTIAL",
                    "Fill underlay leaves a part of this area without rows. "
                    "Add Edge run or reduce the row spacing",
                    rid,
                    spacing,
                )
    return _meet(runs, start)


def _meet(runs: list[UnderlayFragment], start: Point2D) -> tuple[UnderlayFragment, ...]:
    """Give the last needle the exact top start when both are the same hole."""
    if runs:
        last = runs[-1]
        end = last.commands[-1].target
        if end != start and end.coincides(start):
            commands = (*last.commands[:-1], Stitch(target=start))
            runs[-1] = UnderlayFragment(
                last.region_id, last.kind, last.initial_position, commands
            )
    return tuple(runs)
