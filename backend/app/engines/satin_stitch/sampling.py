"""Balanced longitudinal sampling and controlled inner-edge retraction."""

from bisect import bisect_left, bisect_right
from dataclasses import dataclass
from itertools import accumulate, pairwise
from math import ceil, fsum, isfinite, ulp

from app.domain.geometry import Point2D
from app.geometry.precision import LimitError, finite
from app.geometry.primitives import add, lerp, multiply, subtract

from .column import Correspondence, Section
from .models import Failure, Rail, SatinOptions, Spacing


def spacing(gaps: list[float]) -> Spacing | None:
    if not gaps:
        return None
    return Spacing(len(gaps), min(gaps), max(gaps), fsum(gaps) / len(gaps))


def offset(section: Section, amount: float) -> Section:
    if not amount:
        return section
    direction = section.direction
    if direction is None or section.width_mm + 2 * amount <= 0:
        raise Failure("INVALID_COMPENSATION", "Reduce compensation or remove the taper")
    extension = multiply(direction, amount)
    return Section(
        subtract(section.left, extension),
        add(section.right, extension),
        section.left_mm,
        section.right_mm,
    )


def _map(value: float, source: tuple[float, ...], target: tuple[float, ...]) -> float:
    if source is target:
        return value
    if value == source[-1]:
        return target[-1]
    i = bisect_right(source, value) - 1
    t = (value - source[i]) / (source[i + 1] - source[i])
    return target[i] + t * (target[i + 1] - target[i])


def _density(path: Correspondence, opts: SatinOptions) -> tuple[float, ...]:
    if not opts.adaptive_density_enabled:
        return path.cumulative
    increments = []
    for i, (a, b) in enumerate(pairwise(path.sections)):
        center = path.cumulative[i + 1] - path.cumulative[i]
        inner, outer = sorted((b.left_mm - a.left_mm, b.right_mm - a.right_mm))
        # Favor the longer edge until that would crowd the shorter one.
        lower = outer / opts.maximum_pitch_ratio
        upper = inner / opts.minimum_pitch_ratio
        increments.append(min(upper, max(center, outer)) if lower <= upper else center)
    arc = tuple(accumulate(increments, initial=0.0))
    if any(b <= a for a, b in pairwise(arc)):
        raise Failure("NUMERICAL_PRECISION_LIMIT", "Density progression is not representable")
    return arc


def _grid(
    path: Correspondence,
    pitch: float,
    opts: SatinOptions,
    exit_point: Point2D | None,
    compensation: float,
) -> list[float]:
    curve = _density(path, opts)
    ratio = curve[-1] / (pitch / 2) if pitch / 2 else float("inf")
    if not isfinite(ratio) or ratio > opts.maximum_generated_stitches + 1:
        raise LimitError("Increase spacing or the command limit")
    count = max(1, round(ratio) if abs(ratio - round(ratio)) <= 8 * ulp(ratio) else ceil(ratio))
    backwards = opts.reverse_direction
    if path.closed:
        count = max(4, count + count % 2)
    elif exit_point is not None:
        end = offset(path.sections[0 if backwards else -1], compensation)
        first, other = (
            (end.left, end.right) if opts.starting_rail == "LEFT" else (end.right, end.left)
        )
        if not exit_point.coincides(first) and not exit_point.coincides(other):
            raise Failure(
                "ENTRY_EXIT_CONFLICT", "Exit must lie on the chosen final cross-section"
            )
        if not exit_point.coincides(other if count % 2 else first):
            count += 1
            if ratio / count < opts.minimum_pitch_ratio:
                raise Failure("ENTRY_EXIT_CONFLICT", "Exit parity would crowd the column")
    if count > opts.maximum_generated_stitches:
        raise LimitError("Parity or spacing exceeds the command limit")
    seam = opts.closed_column_seam * path.length_mm
    origin = _map(seam, path.cumulative, curve)
    positions = []
    for i in range(count + 1):
        if path.closed and i in (0, count):
            positions.append(seam)
            continue
        step = curve[-1] * (i / count)
        if path.closed:
            s = (origin - step if backwards else origin + step) % curve[-1]
        else:
            s = curve[-1] - step if backwards else step
        positions.append(_map(s, curve, path.cumulative))
    return positions


@dataclass(frozen=True, slots=True)
class Sample:
    along: float
    side: Rail
    point: Point2D
    rail_mm: float
    width: float


def _gaps(values: list[float], length: float, closed: bool, reverse: bool) -> list[float]:
    if not values:
        return []
    gaps = []
    if closed:
        values.append(values[0])
    for a, b in pairwise(values):
        gap = a - b if reverse else b - a
        if closed and gap <= 0:
            gap += length
        if gap <= 0:
            raise Failure("NUMERICAL_PRECISION_LIMIT", "Indistinguishable sampling positions")
        gaps.append(finite(gap))
    return gaps


@dataclass(frozen=True, slots=True)
class Grid:
    samples: list[Sample]
    advances: Spacing
    pitch: dict[Rail, Spacing | None]
    edge_pitch: dict[Rail, Spacing | None]
    retracted: set[int]


def sample(
    path: Correspondence,
    pitch: float,
    opts: SatinOptions,
    compensation: float,
    exit_point: Point2D | None,
) -> Grid:
    along = _grid(path, pitch, opts, exit_point, compensation)
    samples = []
    left_first = opts.starting_rail == "LEFT"
    for i, s in enumerate(along):
        section = path.at(s)
        left = left_first == (i % 2 == 0)
        samples.append(
            Sample(
                s,
                "LEFT" if left else "RIGHT",
                section.left if left else section.right,
                section.left_mm if left else section.right_mm,
                section.width_mm,
            )
        )
    advances = _gaps(
        along[:-1] if path.closed else along,
        path.length_mm,
        path.closed,
        opts.reverse_direction,
    )
    retracted = set()
    raw = {}
    edges = {}
    threshold = opts.short_stitch_threshold_mm or pitch * opts.minimum_pitch_ratio
    guides = sorted(path.guide_distances)
    rounding = 16 * ulp(path.length_mm)
    for start in (0, 1):
        side = samples[start].side
        length = path.sections[-1].left_mm if side == "LEFT" else path.sections[-1].right_mm
        ids = range(start, len(samples) - int(path.closed), 2)
        gaps = _gaps(
            [samples[i].rail_mm for i in ids], length, path.closed, opts.reverse_direction
        )
        raw[side] = spacing(gaps)
        if opts.short_stitch_control_enabled:
            for j in range(1, len(ids) - 1, 2):
                i = ids[j]
                s = samples[i].along
                nearest = bisect_left(guides, s - rounding)
                if nearest < len(guides) and guides[nearest] <= s + rounding:
                    continue
                reference = fsum(advances[i - 2 : i + 2])
                if (
                    max(gaps[j - 1], gaps[j]) < threshold
                    and gaps[j - 1] + gaps[j] + rounding < reference
                    and samples[i].width + 2 * compensation
                    > opts.minimum_preferred_stitch_length_mm
                ):
                    retracted.add(i)
        edges[side] = spacing(
            _gaps(
                [samples[i].rail_mm for i in ids if i not in retracted],
                length,
                path.closed,
                opts.reverse_direction,
            )
        )
    return Grid(samples, spacing(advances), raw, edges, retracted)


def needle(section: Section, side: Rail, shorten: bool, fraction: float) -> Point2D:
    a, b = (section.left, section.right) if side == "LEFT" else (section.right, section.left)
    return lerp(a, b, fraction) if shorten else a
