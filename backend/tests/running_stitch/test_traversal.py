import pytest

from app.domain.geometry import (
    CubicBezierSegment,
    LineSegment,
    Point2D,
    Polyline,
    QuadraticBezierSegment,
    VectorPath,
)
from app.domain.parameters import TripleRunningParameters
from app.engines.running_stitch import RunningOptions, Status, generate, generate_points
from app.geometry import Affine, GeometryError, PathMeasure

from . import lengths, line, p, positions, rectangle, single


def test_mixed_stationary_junction() -> None:
    path = VectorPath(
        segments=(
            line(3),
            QuadraticBezierSegment(start=p(3), control=p(3), end=p(3, 4)),
            CubicBezierSegment(start=p(3, 4), control1=p(3, 5), control2=p(4, 6), end=p(5, 6)),
            LineSegment(start=p(5, 6), end=p(8, 6)),
        ),
        closed=False,
    )
    original = path.model_dump_json()
    result = generate(path, single(2))
    assert result.statistics.detected_corners == result.statistics.preserved_corners == 1
    assert p(3) in positions(result)
    assert result == generate(path, single(2))
    assert original == path.model_dump_json()
    reverse = generate(path, single(2), options=RunningOptions(reverse_direction=True))
    assert reverse.initial_position == p(8, 6) and reverse.final_position == p(0)
    assert p(3) in positions(reverse)


def test_corner_order_at_revisited_coordinate() -> None:
    curve = QuadraticBezierSegment(start=p(0), control=p(2, 2), end=p(4))
    path = VectorPath(
        segments=(
            curve,
            LineSegment(start=p(4), end=p(2, 1)),
            LineSegment(start=p(2, 1), end=p(2, 4)),
        ),
        closed=False,
    )
    metric = PathMeasure(path)
    assert metric.points.count(p(2, 1)) == 2
    assert len(metric.junction_indices) == 2
    assert metric.resample(100, preserve_corners=True) == (p(0), p(4), p(2, 1), p(2, 4))
    result = generate(path, single())
    assert result.statistics.detected_corners == 2


def test_repeated_points_and_reversal() -> None:
    points = [p(0), p(2), p(2), p(1), p(1, 0.25), p(2, 0.25)]
    opts = RunningOptions(minimum_stitch_length_mm=0.5, corner_detection_angle_deg=90)
    result = generate_points(points, single(3), closed=False, options=opts)
    assert positions(result) == points[:2] + points[3:]
    assert result.statistics.preserved_corners == 3 and result.status == Status.WARNING
    assert result.diagnostics[0].stitch_index == 2
    loop = generate_points([*rectangle.points, p(0), p(0)], single(), closed=True)
    assert loop.commands == generate(rectangle, single()).commands


@pytest.mark.parametrize(
    "threshold,preserve,expected", [(90, True, 2), (91, True, 1), (45, False, 1)]
)
def test_threshold(threshold: float, preserve: bool, expected: int) -> None:
    path = Polyline(points=(p(0), p(1), p(1, 1)), closed=False)
    opts = RunningOptions(
        corner_detection_angle_deg=threshold,
        preserve_corners=preserve,
        maximum_curve_deviation_mm=1,
    )
    result = generate(path, single(5), options=opts)
    assert len(result.commands) == expected
    assert result.statistics.preserved_corners == expected - 1


@pytest.mark.parametrize("reverse", [True, False])
def test_closed_projected_seam(reverse: bool) -> None:
    opts = RunningOptions(reverse_direction=reverse, projection_limit_mm=0.25)
    result = generate(rectangle, single(), options=opts, entry=p(12, -0.2), exit_point=p(12))
    points = positions(result)
    assert points[0] == points[-1] == p(12)
    assert (points[1].x < 12) == reverse
    assert result.statistics.preserved_corners == 4
    assert result.statistics.movement_length_mm == pytest.approx(140)
    assert result.diagnostics[0].code == "SEAM_PROJECTED"
    assert result.diagnostics[0].measured_mm == pytest.approx(0.2)
    assert min(lengths(result)) > 0
    corner = generate(rectangle, single(), entry=p(40, 30), options=opts)
    assert corner.initial_position == corner.final_position == p(40, 30)
    assert len(corner.commands) == 56


def test_nearest_and_explicit_exit() -> None:
    opts = RunningOptions(nearest_endpoint=True)
    r = generate(line(10), single(), entry=p(11, 1), exit_point=p(0), options=opts)
    assert positions(r) == [p(i * 2.5) for i in reversed(range(5))]
    assert generate(line(10), single(), entry=p(-1), options=opts).initial_position == p(0)
    r = generate(
        line(10),
        single(),
        entry=p(10),
        exit_point=p(0),
        options=RunningOptions(reverse_direction=True),
    )
    assert r.initial_position == p(10) and r.final_position == p(0)


@pytest.mark.parametrize(
    "entry,exit_point,nearest,closed,code",
    [
        (p(11), None, False, False, "INVALID_ENTRY_POINT"),
        (p(5), None, True, False, "AMBIGUOUS_ENTRY"),
        (None, None, True, False, "INVALID_ENTRY_POINT"),
        (p(0), None, True, True, "INVALID_ENTRY_POINT"),
        (p(10, 1), None, False, True, "INVALID_ENTRY_POINT"),
        (p(20, 15), None, False, True, "AMBIGUOUS_ENTRY"),
        (p(40), p(0), False, True, "INVALID_EXIT_POINT"),
        (None, p(0), False, False, "INVALID_EXIT_POINT"),
    ],
)
def test_entry_errors(
    entry: Point2D | None, exit_point: Point2D | None, nearest: bool, closed: bool, code: str
) -> None:
    result = generate(
        rectangle if closed else line(10),
        single(),
        entry=entry,
        exit_point=exit_point,
        options=RunningOptions(nearest_endpoint=nearest),
    )
    assert not result.commands and result.diagnostics[0].code == code


def test_nearest_tie_is_opt_in() -> None:
    metric = PathMeasure(rectangle)
    assert metric.closest(p(20, 15)).point == p(20)
    with pytest.raises(GeometryError):
        metric.closest(p(20, 15), require_unique=True)
    assert metric.closest(p(0), require_unique=True).point == p(0)


@pytest.mark.parametrize("angle", [0, 17, 45, 90, 137.3, 270])
def test_transforms_and_repeats(angle: float) -> None:
    shape = Affine.rotation(angle).then(Affine.translation(-31.25, 7.125)).apply(rectangle)
    result = generate(shape, single())
    assert len(result.commands) == 56
    assert lengths(result) == pytest.approx([2.5] * 56, abs=1e-12)
    triple = generate(shape, TripleRunningParameters(stitch_length_mm=2.5, repeat_count=3))
    assert len(triple.commands) == 3 * len(result.commands)
    assert triple.statistics.movement_length_mm == pytest.approx(
        3 * result.statistics.movement_length_mm
    )
    assert triple.final_position == result.final_position == result.initial_position
