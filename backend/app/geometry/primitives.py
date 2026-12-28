"""Point2D also represents a free vector in the design plane."""

from fractions import Fraction
from math import atan2, cos, degrees, hypot, radians, sin

from app.domain.geometry import Point2D

from .precision import GeometryError, finite, parameter

ORIGIN = Point2D(x=0, y=0)


def add(a: Point2D, b: Point2D) -> Point2D:
    return Point2D(x=a.x + b.x, y=a.y + b.y)


def subtract(a: Point2D, b: Point2D) -> Point2D:
    return Point2D(x=a.x - b.x, y=a.y - b.y)


def multiply(v: Point2D, k: float) -> Point2D:
    k = finite(k)
    return Point2D(x=v.x * k, y=v.y * k)


def dot(a: Point2D, b: Point2D) -> float:
    return finite(a.x * b.x + a.y * b.y, "dot product")


def cross(a: Point2D, b: Point2D) -> float:
    return finite(a.x * b.y - a.y * b.x, "cross product")


def distance(a: Point2D, b: Point2D) -> float:
    return finite(hypot(b.x - a.x, b.y - a.y), "distance")


def squared_distance(a: Point2D, b: Point2D) -> float:
    dx, dy = b.x - a.x, b.y - a.y
    return finite(dx * dx + dy * dy, "squared distance")


def magnitude(v: Point2D) -> float:
    return distance(ORIGIN, v)


def normalize(v: Point2D) -> Point2D:
    scale = max(abs(v.x), abs(v.y))
    if not scale:
        raise GeometryError("zero vector has no direction")
    x, y = v.x / scale, v.y / scale
    length = hypot(x, y)
    return Point2D(x=x / length, y=y / length)


def perpendicular(v: Point2D, *, clockwise: bool = False) -> Point2D:
    return Point2D(x=v.y, y=-v.x) if clockwise else Point2D(x=-v.y, y=v.x)


def normalize_angle(angle_deg: float) -> float:
    angle = finite(angle_deg, "angle_deg") % 360.0
    # A negative sub-ULP remainder can round up to exactly 360.
    return 0.0 if angle == 360 else angle


def direction(v: Point2D) -> float:
    if v.x == v.y == 0:
        raise GeometryError("zero vector has no direction")
    return normalize_angle(degrees(atan2(v.y, v.x)))


def angle_between(a: Point2D, b: Point2D) -> float:
    a, b = normalize(a), normalize(b)
    return degrees(atan2(abs(cross(a, b)), dot(a, b)))


def axis(angle_deg: float) -> Point2D:
    angle = normalize_angle(angle_deg)
    if angle % 90 == 0:
        x, y = ((1, 0), (0, 1), (-1, 0), (0, -1))[int(angle // 90)]
        return Point2D(x=x, y=y)
    return Point2D(x=cos(radians(angle)), y=sin(radians(angle)))


def lerp(a: Point2D, b: Point2D, t: float) -> Point2D:
    t = parameter(t)
    if t == 0 or t == 1:
        return a if t == 0 else b
    return Point2D(x=(1 - t) * a.x + t * b.x, y=(1 - t) * a.y + t * b.y)


def midpoint(a: Point2D, b: Point2D) -> Point2D:
    return lerp(a, b, 0.5)


def project_line(p: Point2D, a: Point2D, b: Point2D) -> Point2D:
    unit = normalize(subtract(b, a))
    return add(a, multiply(unit, dot(subtract(p, a), unit)))


def closest_on_segment(p: Point2D, a: Point2D, b: Point2D) -> Point2D:
    if a == b:
        return a
    # Preserve the free coordinate exactly, including on reversed edges.
    if a.y == b.y:
        return Point2D(x=min(max(a.x, b.x), max(min(a.x, b.x), p.x)), y=a.y)
    if a.x == b.x:
        return Point2D(x=a.x, y=min(max(a.y, b.y), max(min(a.y, b.y), p.y)))
    v = subtract(b, a)
    unit = normalize(v)
    run = dot(subtract(p, a), unit)
    if run <= 0:
        return a
    length = magnitude(v)
    return b if run >= length else lerp(a, b, run / length)


def point_segment_distance(p: Point2D, a: Point2D, b: Point2D) -> float:
    # Distance-only queries in chord validation need no temporary domain objects.
    dx, dy = b.x - a.x, b.y - a.y
    length = finite(hypot(dx, dy))
    if not length:
        return distance(p, a)
    ux, uy = dx / length, dy / length
    x, y = p.x - a.x, p.y - a.y
    run = finite(x * ux + y * uy)
    if run <= 0:
        return distance(p, a)
    if run >= length:
        return distance(p, b)
    return finite(abs(x * uy - y * ux))


def orientation(a: Point2D, b: Point2D, c: Point2D) -> int:
    """Exact sign on the supplied binary64 values, including near-collinearity."""
    ax, ay, bx, by, cx, cy = map(Fraction, (a.x, a.y, b.x, b.y, c.x, c.y))
    det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    return (det > 0) - (det < 0)
