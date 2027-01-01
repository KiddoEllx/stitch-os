"""Inset underlay passes that leave the needle at the first top penetration."""

from bisect import bisect_right
from collections.abc import Callable
from dataclasses import dataclass
from itertools import pairwise
from math import ceil, isfinite

from app.domain.geometry import JOIN_TOLERANCE_MM, Point2D, Polyline
from app.domain.parameters import (
    RunningStitchParameters,
    SatinStitchParameters,
    UnderlayLayer,
    UnderlayType,
)
from app.domain.plan import Stitch
from app.engines import running_stitch
from app.engines.running_stitch.models import Severity
from app.geometry import LimitError
from app.geometry import _geos as geo
from app.geometry.primitives import (
    ORIGIN,
    add,
    cross,
    distance,
    lerp,
    magnitude,
    multiply,
    subtract,
)

from .column import Correspondence, Section
from .models import Failure, Rail, SatinDiagnostic, SatinOptions

# A layer without its own inset uses this. Saved plans depend on it, so never change it.
DEFAULT_INSET_MM = 0.5
# A straight stitch may cut this far inside the inset on a curve. Penetrations never do.
CHORD_TOLERANCE_MM = 0.05
# Below one DST step the two sides of a column are no longer distinct.
MINIMUM_ROOM_MM = 0.1
PREFERRED_MINIMUM_MM = 0.3
MAXIMUM_BENDS = 8
# Shorter stitches can round to a single 0.1 mm DST position on both axes.
MINIMUM_STITCH_MM = 0.15
_PRECISION_MM = 1e-7

NAMES = {
    UnderlayType.CENTER_RUN: "Center run",
    UnderlayType.EDGE_RUN: "Edge run",
    UnderlayType.ZIGZAG: "Zigzag",
}
Place = Callable[[float, float], Point2D]


def check_layers(params: SatinStitchParameters) -> None:
    if any(layer.kind == UnderlayType.TATAMI for layer in params.underlay.layers):
        raise Failure(
            "UNSUPPORTED_UNDERLAY",
            "Tatami underlay is not available on Satin. "
            "Choose Center run, Edge run, Zigzag or None",
        )


def has_underlay(params: SatinStitchParameters) -> bool:
    return any(layer.kind != UnderlayType.NONE for layer in params.underlay.layers)


@dataclass(frozen=True, slots=True)
class Placement:
    """Distances run from the top start, in the direction the top stitches travel."""

    path: Correspondence
    ribbon: geo.sh.Polygon
    rails: geo.sh.MultiLineString
    reverse: bool
    seam: float

    def _source(self, t: float) -> float:
        length = self.path.length_mm
        if not self.path.closed:
            return length - t if self.reverse else t
        while t >= length:
            t -= length
        return (self.seam - t if self.reverse else self.seam + t) % length

    def section(self, t: float) -> Section:
        return self.path.at(self._source(t))

    def slants(self, t: float, direction: Point2D) -> tuple[float, float]:
        """Smallest sine between the rung and the left and right rail edges meeting it."""
        path, s = self.path, self._source(t)
        last = len(path.sections) - 2
        i = min(last, bisect_right(path.cumulative, s) - 1)
        cells = {i}
        if s - path.cumulative[i] <= _PRECISION_MM and (i or path.closed):
            cells.add(i - 1 if i else last)
        if path.cumulative[i + 1] - s <= _PRECISION_MM and (i < last or path.closed):
            cells.add(i + 1 if i < last else 0)
        sines = []
        for side in ("left", "right"):
            edges = [
                subtract(getattr(path.sections[j + 1], side), getattr(path.sections[j], side))
                for j in cells
            ]
            sines.append(
                min(
                    (abs(cross(direction, e)) / magnitude(e) for e in edges if e != ORIGIN),
                    default=0.0,
                )
            )
        return sines[0], sines[1]

    def stations(self, start: float, end: float) -> list[float]:
        length = self.path.length_mm
        inner = []
        for s in self.path.cumulative:
            t = s - self.seam
            if self.reverse:
                t = -t if self.path.closed else length - s
            if self.path.closed:
                t %= length
            if start + _PRECISION_MM < t < end - _PRECISION_MM:
                inner.append(t)
        return [start, *sorted(set(inner)), end]

    def across(self, t: float, fraction: float) -> Point2D:
        section = self.section(t)
        return lerp(section.left, section.right, fraction)


class Lanes:
    """Rung positions at the requested perpendicular distance from both rails."""

    def __init__(self, place: Placement, inset: float) -> None:
        self.place = place
        self.inset = inset
        self.left, self.right = place.rails.geoms
        self.cache: dict[float, tuple[float, float, float]] = {}

    def _depth(
        self,
        origin: Point2D,
        direction: Point2D,
        rail: geo.sh.Geometry,
        width: float,
        sine: float,
    ) -> float:
        # Start on the offset of both rail edges, which is a mitre at a corner. Distance to
        # the rail is 1-Lipschitz, so later steps never pass the first solution.
        depth = min(width, self.inset / sine) if sine else width
        for _ in range(64):
            gap = self.inset - geo.sh.distance(
                geo.sh.Point(geo.xy(add(origin, multiply(direction, depth)))), rail
            )
            if gap <= _PRECISION_MM or depth >= width:
                break
            depth += gap
        return depth

    def at(self, t: float) -> tuple[float, float, float]:
        """Left and right rung fractions and the remaining usable width."""
        if t not in self.cache:
            section = self.place.section(t)
            direction, width = section.direction, section.width_mm
            if direction is None:
                return 0.5, 0.5, 0.0
            sines = self.place.slants(t, direction)
            a = self._depth(section.left, direction, self.left, width, sines[0])
            b = self._depth(section.right, multiply(direction, -1), self.right, width, sines[1])
            self.cache[t] = a / width, 1 - b / width, width - a - b
        return self.cache[t]

    def point(self, t: float, u: float) -> Point2D:
        left, right, _ = self.at(t)
        return self.place.across(t, left + u * (right - left))


@dataclass(frozen=True, slots=True)
class Layer:
    points: list[Point2D]
    # Rung fractions where the pass begins and ends, both at distance `along`.
    along: float
    first: float
    last: float
    clearance: float


class Builder:
    def __init__(
        self,
        place: Placement,
        layer: UnderlayLayer,
        limit: float,
        near: float,
        lanes: dict[float, Lanes],
    ) -> None:
        self.place = place
        self.kind = layer.kind
        self.inset = DEFAULT_INSET_MM if layer.inset_mm is None else layer.inset_mm
        assert layer.stitch_length_mm is not None
        self.limit = min(layer.stitch_length_mm, limit)
        self.spacing = layer.spacing_mm
        self.tolerance = min(CHORD_TOLERANCE_MM, self.inset / 2)
        self.near, self.far = near, 1 - near
        length = place.path.length_mm
        closed = place.path.closed
        self.start, self.end = (0.0, length) if closed else (self.inset, length - self.inset)
        # Layers with the same inset share their measured rung positions.
        self.lanes = lanes.setdefault(self.inset, Lanes(place, self.inset))

    def _skip(
        self, reason: str, measured: float | None = None, required: float | None = None
    ) -> Failure:
        return Failure(
            "UNDERLAY_SKIPPED",
            f"{NAMES[self.kind]} underlay left out. {reason}",
            measured=measured,
            constraint=required,
        )

    def _check_room(self, stations: list[float]) -> None:
        required = 2 * self.inset
        if self.end - self.start <= MINIMUM_ROOM_MM:
            length = self.place.path.length_mm
            raise self._skip(
                f"The column is {length:.3g} mm long, too short for a {self.inset:g} mm inset",
                length,
                required,
            )
        if self.kind == UnderlayType.CENTER_RUN:
            points = [geo.xy(self.place.across(t, 0.5)) for t in stations]
            clearance = geo.sh.distance(geo.sh.points(points), self.place.rails).min()
            narrow = clearance < self.inset - _PRECISION_MM
        else:
            narrow = any(self.lanes.at(t)[2] <= MINIMUM_ROOM_MM for t in stations)
        if narrow:
            width = min(self.place.section(t).width_mm for t in stations)
            raise self._skip(
                f"The column narrows to {width:.3g} mm, "
                f"too narrow for a {self.inset:g} mm inset on each side",
                width,
                required,
            )

    def _clear(self, line: geo.sh.Geometry) -> bool:
        limit = self.inset - self.tolerance - _PRECISION_MM
        return bool(
            geo.sh.distance(line, self.place.rails).min() >= limit
            and geo.sh.covers(self.place.ribbon, line).all()
        )

    def _run(self, points: list[Point2D]) -> list[Point2D]:
        """Follow a lane with the running engine's arc spacing and corner anchors."""
        needles = self._follow(points)
        if not _short(needles):
            return needles
        # Tiny lane steps can turn sharply and become mandatory corners. Merge them only
        # here, so that lanes without this defect keep the plans in saved files. A corner
        # may fit only when approached from one of the two directions.
        for lane in (_merge(points), _merge(points[::-1])[::-1]):
            try:
                needles = self._follow(lane)
            except Failure:
                continue
            if not _short(needles):
                return needles
        raise self._skip("It cannot follow this column without stitches too short to sew")

    def _follow(self, points: list[Point2D]) -> list[Point2D]:
        kept = points[:1]
        for p in points[1:]:
            if not p.coincides(kept[-1]):
                kept.append(p)
        closed = self.place.path.closed
        if closed and kept[-1].coincides(kept[0]):
            kept.pop()
        result = running_stitch.generate(
            Polyline(points=tuple(kept), closed=closed),
            RunningStitchParameters(stitch_length_mm=self.limit),
            options=running_stitch.RunningOptions(
                minimum_stitch_length_mm=min(PREFERRED_MINIMUM_MM, self.limit),
                maximum_stitch_length_mm=self.limit,
                maximum_curve_deviation_mm=self.tolerance,
            ),
        )
        if result.initial_position is None or not result.commands:
            issue = result.diagnostics[0]
            if issue.code == "GENERATION_LIMIT_EXCEEDED":
                raise LimitError("Increase the underlay stitch length")
            raise self._skip(issue.message)
        needles = [result.initial_position, *(c.target for c in result.commands)]
        lines = geo.sh.linestrings([[geo.xy(a), geo.xy(b)] for a, b in pairwise(needles)])
        if not self._clear(lines):
            raise self._skip("It cannot follow this column inside the inset")
        return needles

    def _cross(self, a: tuple[float, float], b: tuple[float, float]) -> list[Point2D]:
        return route(self.lanes.point, a, b, self.limit, self._clear, self._blocked)

    def _blocked(self) -> Failure:
        return self._skip("A crossing cannot stay inside the inset")

    def _center(self, stations: list[float]) -> list[Point2D]:
        out = self._run([self.place.across(t, 0.5) for t in stations])
        return out + (out[1:] if self.place.path.closed else out[-2::-1])

    def _edges(self, stations: list[float]) -> list[Point2D]:
        out = self._run([self.lanes.point(t, self.far) for t in stations])
        turn = self.start if self.place.path.closed else self.end
        cross = self._cross((turn, self.far), (turn, self.near))
        order = stations if self.place.path.closed else stations[::-1]
        return out + cross + self._run([self.lanes.point(t, self.near) for t in order])[1:]

    def _zigzag(self, budget: int) -> list[Point2D]:
        assert self.spacing is not None
        span = self.end - self.start
        ratio = span / self.spacing
        if not isfinite(ratio) or 2 * ratio > budget:
            raise LimitError("Increase the underlay zigzag spacing")
        count = max(1, ceil(ratio - 1e-9))
        closed = self.place.path.closed
        if closed:
            count = max(4, count + count % 2)
        steps = [self.start + span * (i / count) for i in range(count)] + [self.end]
        sides = [self.far if i % 2 == 0 else self.near for i in range(count + 1)]
        stops = list(zip(steps, sides, strict=True))
        # The second pass takes the opposite side at every step.
        second = [(t + span if closed else t, 1 - u) for t, u in stops]
        stops += second if closed else second[::-1]
        points = [self.lanes.point(*stops[0])]
        for a, b in pairwise(stops):
            points.extend(self._cross(a, b))
        return points

    def build(self, budget: int) -> Layer:
        stations = self.place.stations(self.start, self.end)
        self._check_room(stations)
        clearance = self.inset - self.tolerance - _PRECISION_MM
        if self.kind == UnderlayType.CENTER_RUN:
            return Layer(self._center(stations), self.start, 0.5, 0.5, clearance)
        points = (
            self._edges(stations)
            if self.kind == UnderlayType.EDGE_RUN
            else self._zigzag(budget)
        )
        left, right, _ = self.lanes.at(self.start)
        first, last = (right, left) if self.near == 0 else (left, right)
        return Layer(points, self.start, first, last, clearance)

    def join(self, previous: Layer, layer: Layer) -> list[Point2D]:
        """Move between two passes. Their insets can differ."""
        clearance = min(previous.clearance, layer.clearance)

        def clear(line: geo.sh.Geometry) -> bool:
            return bool(
                line.distance(self.place.rails) >= clearance and self.place.ribbon.covers(line)
            )

        a, b = (previous.along, previous.last), (layer.along, layer.first)
        return route(self.place.across, a, b, self.limit, clear, self._blocked)


def _short(needles: list[Point2D]) -> bool:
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


def _divide(a: Point2D, b: Point2D, limit: float) -> list[Point2D]:
    length = distance(a, b)
    count = max(1, ceil(length / limit))
    for n in (count, count + 1):
        points = [*(lerp(a, b, i / n) for i in range(1, n)), b]
        if all(distance(p, q) <= limit for p, q in pairwise([a, *points])):
            break
    return points


def route(
    place: Place,
    a: tuple[float, float],
    b: tuple[float, float],
    limit: float,
    clear: Callable[[geo.sh.Geometry], bool],
    blocked: Callable[[], Failure],
    depth: int = 0,
) -> list[Point2D]:
    """Sew straight where possible, otherwise bend with the direction guides."""
    start, end = place(*a), place(*b)
    if start.coincides(end):
        return []
    if clear(geo.sh.LineString([geo.xy(start), geo.xy(end)])):
        return _divide(start, end, limit)
    if depth >= MAXIMUM_BENDS:
        raise blocked()
    middle = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    return [
        *route(place, a, middle, limit, clear, blocked, depth + 1),
        *route(place, middle, b, limit, clear, blocked, depth + 1),
    ]


@geo.guarded
def generate_underlay(
    path: Correspondence,
    ribbon: geo.sh.Polygon,
    params: SatinStitchParameters,
    options: SatinOptions,
    side: Rail,
    arrival: Point2D,
    budget: int,
    obj: str | None,
) -> tuple[Point2D | None, tuple[Stitch, ...], list[SatinDiagnostic]]:
    """Return the first position, its stitches and a warning for every layer left out."""
    # Absorb roundoff where a stitch meets the column boundary exactly.
    ribbon = ribbon.buffer(JOIN_TOLERANCE_MM, join_style="mitre")
    geo.sh.prepare(ribbon)
    rails = geo.sh.MultiLineString(
        [
            [geo.xy(s.left) for s in path.sections],
            [geo.xy(s.right) for s in path.sections],
        ]
    )
    place = Placement(
        path,
        ribbon,
        rails,
        options.reverse_direction,
        options.closed_column_seam * path.length_mm,
    )
    limit = (
        params.split.maximum_piece_length_mm
        if params.split
        else params.maximum_stitch_length_mm
    )
    near = 0.0 if side == "LEFT" else 1.0
    points: list[Point2D] = []
    finish: list[Point2D] = []
    previous: Layer | None = None
    issues = []
    lanes: dict[float, Lanes] = {}
    for item in params.underlay.layers:
        builder = Builder(place, item, limit, near, lanes)
        try:
            layer = builder.build(budget - len(points))
            joined = builder.join(previous, layer) if previous else layer.points[:1]
            rail = route(
                place.across,
                (layer.along, layer.last),
                (0.0, near),
                builder.limit,
                ribbon.covers,
                builder._blocked,
            )
            # Compensation moves the top start along its rung. Only this stitch follows it.
            before = rail[-2] if len(rail) > 1 else layer.points[-1]
            closing = [*rail[:-1], *_divide(before, arrival, builder.limit)]
        except Failure as exc:
            issues.append(
                SatinDiagnostic(
                    exc.code,
                    Severity.WARNING,
                    str(exc),
                    obj,
                    measured_mm=exc.measured,
                    constraint_mm=exc.constraint,
                )
            )
            continue
        points += [*joined, *layer.points[1:]]
        finish = closing
        previous = layer
        if len(points) + len(finish) - 1 > budget:
            raise LimitError("Underlay exceeds the stitch limit. Increase its settings")
    points += finish
    if not points:
        return None, (), issues
    return points[0], tuple(Stitch(target=p) for p in points[1:]), issues
