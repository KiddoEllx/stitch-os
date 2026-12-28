"""Polynomial segments and bounded De Casteljau subdivision."""

from itertools import pairwise
from math import copysign, fsum, sqrt, ulp
from typing import TypeVar

from app.domain.geometry import (
    CubicBezierSegment,
    LineSegment,
    Point2D,
    QuadraticBezierSegment,
    Segment,
)

from .precision import (
    DEFAULT_DEVIATION_MM,
    DEFAULT_LENGTH_ERROR_MM,
    MAX_DEPTH,
    MAX_POINTS,
    AccuracyError,
    LimitError,
    finite,
    limit,
    parameter,
    positive,
)
from .primitives import (
    ORIGIN,
    distance,
    lerp,
    multiply,
    normalize,
    perpendicular,
    subtract,
)

Net = tuple[Point2D, ...]
# Temporary control nets use pairs of binary64 components. Only accepted
# vertices cross the model boundary during adaptive subdivision.
_WorkNet = tuple[complex, ...]
S = TypeVar("S", LineSegment, QuadraticBezierSegment, CubicBezierSegment)


def controls(curve: Segment) -> Net:
    if isinstance(curve, LineSegment):
        return curve.start, curve.end
    if isinstance(curve, QuadraticBezierSegment):
        return curve.start, curve.control, curve.end
    return curve.start, curve.control1, curve.control2, curve.end


def _segment(net: Net) -> Segment:
    if len(net) == 2:
        return LineSegment(start=net[0], end=net[-1])
    if len(net) == 3:
        return QuadraticBezierSegment(start=net[0], control=net[1], end=net[-1])
    return CubicBezierSegment(start=net[0], control1=net[1], control2=net[2], end=net[-1])


def _step(net: Net, t: float) -> Net:
    return tuple(lerp(a, b, t) for a, b in zip(net, net[1:], strict=False))


def _split(net: _WorkNet, t: float) -> tuple[_WorkNet, _WorkNet]:
    left, right = [net[0]], [net[-1]]
    while len(net) > 1:
        net = tuple((1 - t) * a + t * b for a, b in pairwise(net))
        left.append(net[0])
        right.append(net[-1])
    return tuple(left), tuple(reversed(right))


def _point(z: complex) -> Point2D:
    return Point2D(x=z.real, y=z.imag)


def split(curve: S, t: float) -> tuple[S | None, S | None]:
    t = parameter(t)
    if t == 0:
        return None, curve
    if t == 1:
        return curve, None
    left, right = _split(tuple(complex(p.x, p.y) for p in controls(curve)), t)
    return _segment(tuple(map(_point, left))), _segment(tuple(map(_point, right)))


def reverse(curve: S) -> S:
    return _segment(controls(curve)[::-1])


def _evaluate(net: Net, t: float) -> Point2D:
    t = parameter(t)
    while len(net) > 1:
        net = _step(net, t)
    return net[0]


def evaluate(curve: Segment, t: float) -> Point2D:
    return _evaluate(controls(curve), t)


def _differences(net: Net) -> Net:
    return tuple(
        multiply(subtract(b, a), len(net) - 1) for a, b in zip(net, net[1:], strict=False)
    )


def derivative(curve: Segment, t: float) -> Point2D:
    return _evaluate(_differences(controls(curve)), t)


def second_derivative(curve: Segment, t: float) -> Point2D:
    net = _differences(_differences(controls(curve)))
    return _evaluate(net or (ORIGIN,), t)


def tangent(curve: Segment, t: float) -> Point2D:
    return normalize(derivative(curve, t))


def normal(curve: Segment, t: float) -> Point2D:
    return perpendicular(tangent(curve, t))


def _roots(values: list[float]) -> tuple[float, ...]:
    # Derivative in Bernstein form, scaled before solving in the power basis.
    v = [finite(y - x) for x, y in zip(values, values[1:], strict=False)]
    if len(v) == 1 or not any(v):
        return ()
    scale = max(map(abs, v))
    v = [x / scale for x in v]
    c = v[0]
    a, b = (0.0, v[1] - c) if len(v) == 2 else (c - 2 * v[1] + v[2], 2 * (v[1] - c))
    if a == 0:
        return (-c / b,) if b else ()
    disc = b * b - 4 * a * c
    if disc < 0:
        return ()
    q = -0.5 * (b + copysign(sqrt(disc), b))
    return (q / a, c / q) if q else (0.0,)


def extrema(curve: Segment) -> tuple[float, ...]:
    """Interior parameter candidates for either coordinate."""
    net = controls(curve)
    return tuple(
        sorted(
            {
                t
                for key in ("x", "y")
                for t in _roots([getattr(p, key) for p in net])
                if 0 < t < 1
            }
        )
    )


def _flat(net: _WorkNet, chord: float, deviation: float) -> bool:
    """Control hull inside the capsule of the finite chord, including its caps."""
    vector = net[-1] - net[0]
    direction = vector / chord if chord else 0j
    for control in net[1:-1]:
        offset = control - net[0]
        run = offset.real * direction.real + offset.imag * direction.imag
        closest = direction * min(chord, max(0.0, run))
        if abs(offset - closest) > deviation:
            return False
    return True


def _subdivide(
    curve: Segment,
    deviation: float | None,
    length_error: float | None,
    max_depth: int,
    max_points: int = MAX_POINTS,
    min_depth: int = 0,
) -> Net:
    limit(max_depth, MAX_DEPTH, "max_depth")
    if deviation is not None:
        positive(deviation)
    if length_error is not None:
        positive(length_error, "length_error_mm")
    if isinstance(curve, LineSegment):
        return controls(curve)
    original = controls(curve)
    floor = 8 * max(ulp(v) for p in original for v in (p.x, p.y))
    if min(x for x in (deviation, length_error) if x is not None) < floor:
        raise AccuracyError("requested error below coordinate resolution")
    stack = [(tuple(complex(p.x, p.y) for p in original), 0)]
    points = [curve.start]
    while stack:
        net, depth = stack.pop()
        chord = finite(abs(net[-1] - net[0]), "chord")
        flat = deviation is None or _flat(net, chord, deviation)
        if flat and length_error is not None:
            upper = fsum(abs(y - x) for x, y in pairwise(net))
            flat = upper - chord <= length_error / (1 << depth)
        if flat and depth >= min_depth:
            if len(points) >= max_points:
                raise LimitError("curve point budget exhausted")
            vertex = _point(net[-1]) if stack else curve.end
            if vertex != points[-1]:
                points.append(vertex)
        else:
            if depth >= max_depth:
                raise AccuracyError(f"curve tolerance unmet at depth {depth}")
            left, right = _split(net, 0.5)
            stack.extend(((right, depth + 1), (left, depth + 1)))
    return tuple(points)


def flatten_curve(
    curve: Segment, tolerance_mm: float = DEFAULT_DEVIATION_MM, *, max_depth: int = MAX_DEPTH
) -> Net:
    return _subdivide(curve, tolerance_mm, None, max_depth)


def arc_length(
    curve: Segment, error_mm: float = DEFAULT_LENGTH_ERROR_MM, *, max_depth: int = MAX_DEPTH
) -> float:
    points = _subdivide(curve, None, error_mm, max_depth)
    return finite(fsum(distance(a, b) for a, b in zip(points, points[1:], strict=False)))
