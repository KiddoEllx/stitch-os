import math

import pytest

from app.domain.geometry import PolygonGeometry, Polyline
from app.geometry import cleanup
from app.geometry import intersections as ix
from app.geometry import polygons as pg
from app.geometry.paths import reverse_path
from app.geometry.precision import GeometryError

from . import box, p, polygon


def test_reference(
    rectangle: PolygonGeometry,
    triangle: PolygonGeometry,
    holed: PolygonGeometry,
    concave: PolygonGeometry,
) -> None:
    for region, area, perimeter in [
        (rectangle, 5000, 300),
        (triangle, 600, 120),
        (holed, 8400, 560),
        (concave, 20, 24),
    ]:
        assert pg.area(region) == area and pg.perimeter(region) == perimeter
        assert pg.validate_polygon(region) == ()
    assert pg.centroid(rectangle) == p(50, 25)
    assert pg.centroid(holed) == p(50, 50)
    assert pg.centroid(triangle).x == 10 and pg.centroid(triangle).y == pytest.approx(40 / 3)
    assert pg.classify(p(1, 5), concave) == pg.Location.INSIDE
    assert pg.classify(p(5, 5), concave) == pg.Location.OUTSIDE
    assert pg.contains(concave, box(0, 0, 2, 2))
    assert not pg.contains(concave, box(0, 0, 4, 4))


def test_orientation(holed: PolygonGeometry) -> None:
    assert pg.signed_area(reverse_path(holed.exterior)) == -10000
    normal = pg.normalize_rings(holed)
    assert pg.winding(normal.exterior) == pg.Winding.CCW
    assert pg.winding(normal.holes[0]) == pg.Winding.CW
    assert pg.normalize_rings(normal) == normal
    assert pg.classify(p(50, 50), normal) == pg.Location.OUTSIDE
    assert pg.classify(p(50, 30), normal) == pg.Location.BOUNDARY
    assert pg.classify(p(0, 0), normal) == pg.Location.BOUNDARY
    assert not pg.intersects(holed, box(40, 40, 5, 5))


def test_validation(crossed: PolygonGeometry, rectangle: PolygonGeometry) -> None:
    assert cleanup.self_intersects(crossed.exterior)
    assert "self_intersection" in {issue.code for issue in pg.validate_polygon(crossed)}
    assert pg.winding(crossed.exterior) == pg.Winding.DEGENERATE
    for bad in (
        crossed,
        polygon((0, 0), (1, 0), (2, 0)),
        PolygonGeometry(exterior=rectangle.exterior, holes=(box(110, 2, 3, 3).exterior,)),
        PolygonGeometry(exterior=rectangle.exterior, holes=(crossed.exterior,)),
        PolygonGeometry(
            exterior=rectangle.exterior,
            holes=(box(2, 2, 6, 6).exterior, box(3, 3, 6, 6).exterior),
        ),
    ):
        assert pg.validate_polygon(bad)
        with pytest.raises(GeometryError, match="invalid polygon"):
            pg.offset(bad, 0)
    with pytest.raises(GeometryError):
        pg.centroid([])
    assert pg.area([]) == 0
    assert pg.boolean("UNION", []) == ()


@pytest.mark.parametrize("dx", [0, 1.5, 5, 10, 11])
def test_overlay(dx: float) -> None:
    a, b = box(0, 0, 10, 10), box(dx, 0, 10, 10)
    combined = pg.boolean("UNION", [a, b])
    common = pg.boolean("INTERSECTION", [a, b])
    assert combined == pg.boolean("UNION", [b, a])
    assert pg.area(common) == max(0, 10 - dx) * 10
    assert pg.area(combined) + pg.area(common) == 200
    assert pg.area(pg.boolean("SYMMETRIC_DIFFERENCE", [a, b])) == 200 - 2 * pg.area(common)
    assert pg.area(pg.boolean("DIFFERENCE", [a, b])) == 100 - pg.area(common)
    assert pg.intersects(a, b) == (dx <= 10)
    if dx >= 10:
        assert common == ()


def test_disconnected_and_nested(
    disconnected: tuple[PolygonGeometry, ...], holed: PolygonGeometry
) -> None:
    result = pg.boolean("UNION", disconnected)
    assert [pg.area(r) for r in result] == [12, 4]
    assert pg.boolean("INTERSECTION", disconnected) == ()
    inner = box(30, 30, 40, 40)
    outer = box(0, 0, 100, 100)
    assert pg.boolean("DIFFERENCE", [outer, inner]) == (pg.normalize_rings(holed),)
    assert pg.area(pg.boolean("UNION", [holed, inner])) == 10000
    assert pg.area(pg.boolean("DIFFERENCE", [outer, inner, box(5, 5, 10, 10)])) == 8300
    assert pg.boolean("INTERSECTION", [outer, box(100, 100, 1, 1)]) == ()
    combined = pg.boolean("UNION", [outer, box(110, 110, 0.0001, 0.0001)])
    assert len(combined) == 2 and pg.area(combined[1]) == pytest.approx(1e-8)


def test_offsets(
    rectangle: PolygonGeometry, holed: PolygonGeometry, concave: PolygonGeometry
) -> None:
    assert pg.area(pg.offset(rectangle, 1, join=pg.Join.MITER)) == 102 * 52
    assert pg.area(pg.offset(rectangle, -1)) == 98 * 48
    assert pg.area(pg.offset(holed, 1, join="MITER")) == 102**2 - 38**2
    assert pg.area(pg.offset(holed, -1, join="MITER")) == 98**2 - 42**2
    assert pg.area(pg.offset(rectangle, 1, join="BEVEL")) == 5302
    assert pg.area(pg.offset(rectangle, 1, quadrant_segments=64)) == pytest.approx(
        5300 + math.pi, abs=0.001
    )
    assert pg.area(pg.offset(concave, 1, join="MITER")) == 48
    assert pg.area(pg.offset(concave, -0.5, join="MITER")) == 9
    assert pg.offset(rectangle, -26) == ()
    assert pg.offset(rectangle, 0) == (rectangle,)
    narrow = polygon(
        (0, 0),
        (4, 0),
        (4, 1.8),
        (6, 1.8),
        (6, 0),
        (10, 0),
        (10, 4),
        (6, 4),
        (6, 2.2),
        (4, 2.2),
        (4, 4),
        (0, 4),
    )
    assert len(pg.offset(narrow, -0.3)) == 2
    spike = polygon((0, 0), (5, 0), (0.2, 0.1))
    assert pg.area(pg.offset(spike, 0.1, join="MITER", miter_limit=2)) < pg.area(
        pg.offset(spike, 0.1, join="MITER", miter_limit=10)
    )


def test_parallel(rectangle: PolygonGeometry) -> None:
    path = Polyline(points=(p(0, 0), p(5, 0)), closed=False)
    assert pg.parallel_offset(path, 1)[0].points == (p(0, 1), p(5, 1))
    assert pg.parallel_offset(path, -1)[0].points == (p(0, -1), p(5, -1))
    assert pg.signed_area(pg.parallel_offset(rectangle.exterior, 1, join="MITER")[0]) == 98 * 48
    assert pg.parallel_offset(rectangle.exterior, 30) == ()
    with pytest.raises(GeometryError):
        pg.signed_area(path)
    for kwargs in ({"miter_limit": 0}, {"quadrant_segments": -1}, {"quadrant_segments": True}):
        with pytest.raises(GeometryError):
            pg.offset(rectangle, 2, **kwargs)


def test_cleanup() -> None:
    a, b, c, d = p(0, 0), p(1, 0), p(2, 0), p(2, 1)
    assert cleanup.deduplicate((a, a, b, b, c, a), closed=True) == (a, b, c)
    assert cleanup.short_edges((a, a, b, c, p(1e-6, 0)), 1e-5, closed=True) == (0, 4)
    line = Polyline(points=(a, b, c, d), closed=False)
    assert cleanup.remove_collinear(line).points == (a, c, d)
    assert cleanup.simplify(line, 0.01).points == (a, c, d)
    assert line.points == (a, b, c, d)
    ring = Polyline(points=(b, c, d, a), closed=True)
    assert cleanup.remove_collinear(ring).points == (c, d, a)
    assert cleanup.simplify(ring, 0.01).closed
    bow = polygon((0, 0), (1, 1), (0, 1), (1, 0)).exterior
    with pytest.raises(GeometryError):
        cleanup.simplify(bow, 1)


def test_linear_intersections() -> None:
    a, b, c, d = p(-5, 0), p(5, 0), p(1, -1), p(1, 1)
    assert ix.line_line(a, b, c, d).points == (p(1, 0),)
    assert ix.line_line(a, b, b, a).coincident_lines
    assert ix.line_line(a, b, p(2, 2), p(3, 2)).empty
    assert ix.line_segment(a, b, p(-6, 0), p(0, 0)).overlaps == ((p(-6, 0), p(0, 0)),)
    assert ix.line_segment(a, b, d, p(2, 2)).empty
    assert ix.segment_segment(a, b, c, d).points == (p(1, 0),)
    assert ix.segment_segment(a, b, b, d).endpoint_contacts == (b,)
    assert ix.segment_segment(a, b, p(0, 0), p(8, 0)).overlaps == ((p(0, 0), b),)
    assert ix.segment_segment(a, b, b, p(8, 0)).endpoint_contacts == (b,)
    assert ix.segment_segment(a, b, p(6, 0), p(7, 0)).empty
    assert ix.segment_segment(a, b, p(6, 1), p(6, -1)).empty
    assert ix.segment_segment(a, a, b, b).empty
    assert ix.segment_segment(a, a, a, b).points == (a,)
    assert ix.segment_segment(a, b, a, a).points == (a,)
    assert ix.line_segment(a, b, a, a).points == (a,)
    with pytest.raises(GeometryError):
        ix.line_line(a, a, c, d)
    hit = ix.line_line(p(0, 0), p(1, 1e-14), p(0, 1), p(1, 1))
    assert hit.points[0].x == pytest.approx(1e14)


def test_boundary_hits(holed: PolygonGeometry, negative: PolygonGeometry) -> None:
    a, b = p(-1, 50), p(110, 50)
    result = ix.segment_polygon(a, b, holed)
    assert [q.x for q in result.points] == [0, 30, 70, 100]
    assert ix.segment_polygon(p(-16, -17), p(-4, -17), negative).points == (
        p(-15, -17),
        p(-5, -17),
    )
    assert ix.segment_polyline(a, b, holed.exterior).points == (p(0, 50), p(100, 50))
    assert ix.segment_polyline(p(0, 0), p(0, 0), holed.exterior).endpoint_contacts == (p(0, 0),)
    touch = Polyline(points=(p(-1, 1), p(1, -1)), closed=False)
    assert ix.polyline_polyline(touch, holed.exterior).points == (p(0, 0),)
    assert ix.segment_polygon(p(10, 0), p(60, 0), holed).overlaps == ((p(10, 0), p(60, 0)),)
