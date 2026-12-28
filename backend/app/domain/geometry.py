"""Millimeter-space structures. No topology or curve operations."""

from typing import Annotated, Literal, Self

from pydantic import Field, StrictBool, model_validator

from .common import Length, Number, Ordered, Value

JOIN_TOLERANCE_MM = 1e-9


class Point2D(Value):
    x: Number
    y: Number

    def coincides(self, other: "Point2D") -> bool:
        return max(abs(self.x - other.x), abs(self.y - other.y)) <= JOIN_TOLERANCE_MM


class Size2D(Value):
    width: Length
    height: Length


class BoundingBox(Value):
    min_x: Number
    min_y: Number
    max_x: Number
    max_y: Number

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if self.min_x > self.max_x or self.min_y > self.max_y:
            raise ValueError("min_x and min_y must not exceed their corresponding maxima")
        return self


class Polyline(Value):
    kind: Literal["polyline"] = "polyline"
    points: Annotated[Ordered[Point2D], Field(min_length=2)]
    closed: StrictBool

    @model_validator(mode="after")
    def vertices(self) -> Self:
        for i, point in enumerate(self.points[1:], 1):
            if point.coincides(self.points[i - 1]):
                raise ValueError(f"points[{i}] repeats the preceding vertex")
        if self.points[0].coincides(self.points[-1]):
            raise ValueError("omit the repeated first point and use closed=true")
        if self.closed and len(set(self.points)) < 3:
            raise ValueError("closed polyline needs at least three distinct vertices")
        return self


class _Segment(Value):
    start: Point2D
    end: Point2D

    @model_validator(mode="after")
    def endpoints(self) -> Self:
        if self.start.coincides(self.end):
            raise ValueError("segment endpoints must differ")
        return self


class LineSegment(_Segment):
    kind: Literal["line"] = "line"


class QuadraticBezierSegment(_Segment):
    kind: Literal["quadratic"] = "quadratic"
    control: Point2D


class CubicBezierSegment(_Segment):
    kind: Literal["cubic"] = "cubic"
    control1: Point2D
    control2: Point2D


Segment = Annotated[
    LineSegment | QuadraticBezierSegment | CubicBezierSegment, Field(discriminator="kind")
]


class VectorPath(Value):
    kind: Literal["vector_path"] = "vector_path"
    segments: Annotated[Ordered[Segment], Field(min_length=1)]
    closed: StrictBool

    @model_validator(mode="after")
    def continuity(self) -> Self:
        for i, segment in enumerate(self.segments[1:], 1):
            if not self.segments[i - 1].end.coincides(segment.start):
                raise ValueError(f"segments[{i}].start must meet the previous end")
        if self.closed != self.segments[-1].end.coincides(self.segments[0].start):
            raise ValueError("closed must agree with the explicit final segment endpoint")
        if (
            self.closed
            and len(self.segments) == 2
            and all(isinstance(s, LineSegment) for s in self.segments)
        ):
            raise ValueError("two straight segments cannot form a closed boundary")
        return self


Path = Annotated[Polyline | VectorPath, Field(discriminator="kind")]


class PolygonGeometry(Value):
    kind: Literal["polygon"] = "polygon"
    exterior: Path
    holes: Ordered[Path] = ()

    @model_validator(mode="after")
    def boundaries(self) -> Self:
        if not self.exterior.closed:
            raise ValueError("exterior must be closed")
        for i, hole in enumerate(self.holes):
            if not hole.closed:
                raise ValueError(f"holes[{i}] must be closed")
        return self


class SatinColumn(Value):
    kind: Literal["satin_column"] = "satin_column"
    left_rail: Path
    right_rail: Path
    guides: Ordered[LineSegment] = ()

    @model_validator(mode="after")
    def paired_rails(self) -> Self:
        if self.left_rail.closed != self.right_rail.closed:
            raise ValueError("rails must have matching closure")
        if self.left_rail == self.right_rail:
            raise ValueError("rails must be distinct")
        return self


class ManualStitchPath(Value):
    positions: Annotated[Ordered[Point2D], Field(min_length=1)]
