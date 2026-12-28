"""Affine maps of column vectors. A.then(B) applies A first."""

from dataclasses import dataclass
from fractions import Fraction
from typing import Self, TypeVar

from app.domain.geometry import (
    CubicBezierSegment,
    LineSegment,
    ManualStitchPath,
    Point2D,
    PolygonGeometry,
    Polyline,
    QuadraticBezierSegment,
    SatinColumn,
    VectorPath,
)

from .precision import GeometryError, finite
from .primitives import ORIGIN, axis

Geometry = (
    Point2D
    | Polyline
    | VectorPath
    | LineSegment
    | QuadraticBezierSegment
    | CubicBezierSegment
    | PolygonGeometry
    | SatinColumn
    | ManualStitchPath
)
G = TypeVar("G", bound=Geometry)


@dataclass(frozen=True, slots=True)
class Affine:
    a: float = 1
    b: float = 0
    c: float = 0
    d: float = 1
    tx: float = 0
    ty: float = 0

    def __post_init__(self) -> None:
        for v in (self.a, self.b, self.c, self.d, self.tx, self.ty):
            finite(v, "affine coefficient")
        if self._det() == 0:
            raise GeometryError("singular affine transformation")

    def _det(self) -> Fraction:
        return Fraction(self.a) * Fraction(self.d) - Fraction(self.b) * Fraction(self.c)

    @classmethod
    def translation(cls, x: float, y: float) -> Self:
        return cls(tx=x, ty=y)

    @classmethod
    def scale(cls, x: float, y: float | None = None) -> Self:
        return cls(a=x, d=x if y is None else y)

    @classmethod
    def rotation(cls, angle_deg: float, pivot: Point2D = ORIGIN) -> Self:
        u = axis(angle_deg)
        return cls(
            u.x,
            -u.y,
            u.y,
            u.x,
            (1 - u.x) * pivot.x + u.y * pivot.y,
            (1 - u.x) * pivot.y - u.y * pivot.x,
        )

    @classmethod
    def reflect_horizontal(cls, y: float = 0) -> Self:
        return cls(d=-1, ty=2 * finite(y))

    @classmethod
    def reflect_vertical(cls, x: float = 0) -> Self:
        return cls(a=-1, tx=2 * finite(x))

    def then(self, after: "Affine") -> "Affine":
        p, q = self, after
        return Affine(
            q.a * p.a + q.b * p.c,
            q.a * p.b + q.b * p.d,
            q.c * p.a + q.d * p.c,
            q.c * p.b + q.d * p.d,
            q.a * p.tx + q.b * p.ty + q.tx,
            q.c * p.tx + q.d * p.ty + q.ty,
        )

    def inverse(self) -> "Affine":
        det = self._det()
        a, b, c, d = (float(Fraction(x) / det) for x in (self.d, -self.b, -self.c, self.a))
        return Affine(a, b, c, d, -a * self.tx - b * self.ty, -c * self.tx - d * self.ty)

    def apply(self, geometry: G) -> G:
        g = geometry
        if isinstance(g, Point2D):
            return Point2D(
                x=self.a * g.x + self.b * g.y + self.tx, y=self.c * g.x + self.d * g.y + self.ty
            )
        if isinstance(g, Polyline):
            return Polyline(points=tuple(map(self.apply, g.points)), closed=g.closed)
        if isinstance(g, VectorPath):
            return VectorPath(segments=tuple(map(self.apply, g.segments)), closed=g.closed)
        if isinstance(g, PolygonGeometry):
            return PolygonGeometry(
                exterior=self.apply(g.exterior), holes=tuple(map(self.apply, g.holes))
            )
        if isinstance(g, SatinColumn):
            return SatinColumn(
                left_rail=self.apply(g.left_rail),
                right_rail=self.apply(g.right_rail),
                guides=tuple(map(self.apply, g.guides)),
            )
        if isinstance(g, ManualStitchPath):
            return ManualStitchPath(positions=tuple(map(self.apply, g.positions)))
        if isinstance(g, (LineSegment, QuadraticBezierSegment, CubicBezierSegment)):
            return type(g).model_validate(
                {name: self.apply(p) for name, p in vars(g).items() if name != "kind"}
            )
        raise GeometryError("unsupported geometry")
