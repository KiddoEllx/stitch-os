import math

import pytest
from pydantic import ValidationError

from app.domain.design import EmbroideryHoop, EmbroideryObject
from app.domain.geometry import (
    JOIN_TOLERANCE_MM,
    BoundingBox,
    LineSegment,
    ManualStitchPath,
    Point2D,
    PolygonGeometry,
    Polyline,
    SatinColumn,
    Size2D,
    VectorPath,
)

A = Point2D(x=-1.123456789012345, y=0)
B = Point2D(x=2, y=2)
C = Point2D(x=3, y=-2)
AB = LineSegment(start=A, end=B)
BC = LineSegment(start=B, end=C)
CA = LineSegment(start=C, end=A)
OPEN = Polyline(points=(A, B), closed=False)


RING = Polyline(points=(A, B, C), closed=True)


def test_no_unordered_vertices() -> None:
    with pytest.raises(ValidationError, match="unordered"):
        Polyline(points={A, B}, closed=False)


def test_coordinates_and_dimensions() -> None:
    assert A.x == -1.123456789012345
    assert A.model_validate_json(A.model_dump_json()) == A
    assert Size2D(width=1, height=2).height == 2
    assert BoundingBox(min_x=-1, min_y=-3, max_x=-1, max_y=2).min_x == -1


@pytest.mark.parametrize("bad", [math.nan, math.inf, -math.inf, "1", True, None])
def test_bad_coordinates(bad: object) -> None:
    with pytest.raises(ValidationError, match="x"):
        Point2D(x=bad, y=0)


@pytest.mark.parametrize("bad", [0, -1, math.nan, math.inf, False])
def test_bad_dimensions(bad: object) -> None:
    with pytest.raises(ValidationError):
        Size2D(width=bad, height=2)
    with pytest.raises(ValidationError):
        EmbroideryHoop(id="a", name="Ring", shape="RECTANGULAR", width_mm=2, height_mm=bad)


@pytest.mark.parametrize(("x", "y"), [(2, 0), (0, 2)])
def test_inverted_box(x: float, y: float) -> None:
    with pytest.raises(ValidationError, match="maxima"):
        BoundingBox(min_x=x, min_y=y, max_x=1, max_y=1)


@pytest.mark.parametrize(
    ("points", "closed"),
    [
        ((), False),
        ((A,), False),
        ((A, B), True),
        ((A, A, B), False),
        ((A, B, C, A), True),
        ((A, B, A), False),
        ((A, B, A, B), True),
    ],
)
def test_invalid_polyline(points: tuple[Point2D, ...], closed: bool) -> None:
    with pytest.raises(ValidationError):
        Polyline(points=points, closed=closed)


def test_paths_and_continuity_tolerance() -> None:
    near = Point2D(x=B.x + JOIN_TOLERANCE_MM / 2, y=B.y)
    segment = LineSegment(start=near, end=C)
    path = VectorPath(segments=(AB, segment), closed=False)
    assert path.segments[1].start.x == near.x
    assert VectorPath(segments=(AB, BC, CA), closed=True).closed
    far = LineSegment(start=Point2D(x=B.x + JOIN_TOLERANCE_MM * 2, y=B.y), end=C)
    with pytest.raises(ValidationError, match=r"segments\[1\]"):
        VectorPath(segments=(AB, far), closed=False)


def test_invalid_segments_and_closure() -> None:
    with pytest.raises(ValidationError):
        ManualStitchPath(positions=())
    with pytest.raises(ValidationError):
        LineSegment(start=A, end=A)
    for segments, closed in [
        ((), False),
        ((AB,), True),
        ((AB, BC, CA), False),
        ((AB, LineSegment(start=B, end=A)), True),
    ]:
        with pytest.raises(ValidationError):
            VectorPath(segments=segments, closed=closed)


def test_boundaries(fill: EmbroideryObject, satin: EmbroideryObject) -> None:
    assert isinstance(fill.geometry, PolygonGeometry)
    assert fill.geometry.holes[0].closed
    assert isinstance(satin.geometry, SatinColumn)
    assert len(satin.geometry.guides) == 1
    with pytest.raises(ValidationError, match="holes"):
        PolygonGeometry(exterior=RING, holes=(OPEN,))
    with pytest.raises(ValidationError, match="exterior"):
        PolygonGeometry(exterior=OPEN)
    for other in (RING, OPEN):
        with pytest.raises(ValidationError, match="rails"):
            SatinColumn(left_rail=OPEN, right_rail=other)


def test_circular_hoop() -> None:
    hoop = EmbroideryHoop(id="h", name="Circle", width_mm=20, height_mm=20, shape="CIRCULAR")
    assert hoop.usable_boundary is None
    with pytest.raises(ValidationError, match="diameter"):
        EmbroideryHoop.model_validate({**vars(hoop), "width_mm": 21})
    with pytest.raises(ValidationError):
        EmbroideryHoop.model_validate({**vars(hoop), "shape": "OVAL"})
