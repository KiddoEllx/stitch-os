"""Illustrative values only. No production defaults or generated stitching."""

from datetime import UTC, datetime

import pytest

from app.domain.design import (
    EmbroideryDesign,
    EmbroideryHoop,
    EmbroideryLayer,
    EmbroideryObject,
)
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
from app.domain.parameters import (
    ManualStitchParameters,
    RunningStitchParameters,
    SatinStitchParameters,
    SplitSettings,
    Stagger,
    TatamiFillParameters,
    TripleRunningParameters,
    Underlay,
    UnderlayLayer,
    ZigzagParameters,
)
from app.domain.plan import ColorChange, End, Jump, Stitch, StitchPlan, Stop, Trim
from app.domain.project import EmbroideryProject
from app.domain.threads import EmbroideryThread, ThreadColor, ThreadPalette


def point(x: float, y: float) -> Point2D:
    return Point2D(x=x, y=y)


def rectangle(n: float) -> Polyline:
    return Polyline(
        points=(point(-n, -n), point(n, -n), point(n, n), point(-n, n)), closed=True
    )


@pytest.fixture
def outline() -> EmbroideryObject:
    """A. Rectangular running outline."""
    return EmbroideryObject(
        id="outline",
        name="Contour étoilé",
        source_geometry=rectangle(10),
        thread_id="blue",
        parameters=RunningStitchParameters(stitch_length_mm=2.125),
        entry=point(-10, -10),
        exit=point(-10, -10),
    )


@pytest.fixture
def satin() -> EmbroideryObject:
    """B. Two curved rails and a direction guide."""
    left = VectorPath(
        closed=False,
        segments=(
            QuadraticBezierSegment(start=point(0, 0), control=point(1, 2), end=point(3, 2)),
            LineSegment(start=point(3, 2), end=point(4, 2)),
        ),
    )
    right = VectorPath(
        closed=False,
        segments=(
            CubicBezierSegment(
                start=point(0, -2), control1=point(1, -1), control2=point(2, 0), end=point(4, 0)
            ),
        ),
    )
    return EmbroideryObject(
        id="column",
        name="Arc",
        thread_id="gold",
        source_geometry=SatinColumn(
            left_rail=left,
            right_rail=right,
            guides=(LineSegment(start=point(4, 2), end=point(4, 0)),),
        ),
        parameters=SatinStitchParameters(
            spacing_mm=0.5,
            maximum_stitch_length_mm=6,
            pull_compensation_mm=-0.1,
            split=SplitSettings(maximum_piece_length_mm=4),
            underlay=Underlay(
                layers=(
                    UnderlayLayer(kind="CENTER_RUN", stitch_length_mm=2),
                    UnderlayLayer(kind="ZIGZAG", stitch_length_mm=3, spacing_mm=1),
                )
            ),
        ),
    )


@pytest.fixture
def fill() -> EmbroideryObject:
    """C. Tatami area with a hole."""
    return EmbroideryObject(
        id="fill",
        name="حشوة",
        thread_id="blue",
        visible=False,
        source_geometry=PolygonGeometry(exterior=rectangle(8), holes=(rectangle(2),)),
        parameters=TatamiFillParameters(
            row_spacing_mm=0.4,
            stitch_length_mm=3,
            angle_deg=135,
            stagger=Stagger(offset_fraction=0.25, cycle_rows=4),
            pull_compensation_mm=0.2,
            underlay=Underlay(layers=(UnderlayLayer(kind="NONE"),)),
        ),
    )


@pytest.fixture
def design(
    outline: EmbroideryObject, satin: EmbroideryObject, fill: EmbroideryObject
) -> EmbroideryDesign:
    """D. All six instruction variants in two ordered layers."""
    blue = EmbroideryThread(
        id="blue",
        name="Blue",
        color=ThreadColor.from_hex("#064fea"),
        material="cotton",
        weight="40",
        metadata={"note": "échantillon"},
    )
    gold = EmbroideryThread(id="gold", name="Gold", color=ThreadColor.from_hex("#ffd600"))
    line = Polyline(closed=False, points=(point(1, 1), point(0, 0)))
    manual = EmbroideryObject(
        id="manual",
        name="Manual",
        thread_id="gold",
        parameters=ManualStitchParameters(path=ManualStitchPath(positions=line.points)),
    )
    triple = EmbroideryObject(
        id="triple",
        name="Triple",
        thread_id="blue",
        source_geometry=line,
        parameters=TripleRunningParameters(stitch_length_mm=2, repeat_count=3),
    )
    zigzag = EmbroideryObject(
        id="zigzag",
        name="Zigzag",
        thread_id="blue",
        source_geometry=line,
        parameters=ZigzagParameters(width_mm=3, spacing_mm=1),
    )
    return EmbroideryDesign(
        id="design",
        name="Demo",
        revision=2,
        layers=(
            EmbroideryLayer(id="base", name="Base", objects=(fill, outline)),
            EmbroideryLayer(
                id="top", name="Top", locked=True, objects=(satin, manual, triple, zigzag)
            ),
        ),
        palette=ThreadPalette(threads=(gold, blue)),
        hoop=EmbroideryHoop(
            id="hoop",
            name="Test",
            shape="RECTANGULAR",
            width_mm=40,
            height_mm=30,
            usable_boundary=PolygonGeometry(exterior=rectangle(12)),
        ),
        metadata={"draft": True, "number": 1, "extra": None},
    )


@pytest.fixture
def plan() -> StitchPlan:
    """E. Entirely hand-authored. There is no geometry-to-command conversion."""
    return StitchPlan(
        schema_version=1,
        id="plan",
        source_design_id="design",
        source_revision=2,
        initial_position=point(0, 0),
        initial_thread_id="blue",
        finalized=True,
        commands=(
            Jump(target=point(-3.123456789012345, 1)),
            Stitch(target=point(-2, 2)),
            Stitch(target=point(0, 2)),
            Trim(),
            ColorChange(thread_id="gold"),
            Stop(),
            Stitch(target=point(1, 2)),
            End(),
        ),
        generation_metadata={"origin": "hand-authored"},
    )


@pytest.fixture
def empty_project() -> EmbroideryProject:
    """F. Empty editable project."""
    instant = datetime(2026, 12, 27, tzinfo=UTC)
    return EmbroideryProject(
        schema_version=1,
        id="project",
        name="Étoile",
        created_at=instant,
        updated_at=instant,
        design=EmbroideryDesign(id="empty", name="Blank"),
    )


@pytest.fixture
def project(
    empty_project: EmbroideryProject, design: EmbroideryDesign, plan: StitchPlan
) -> EmbroideryProject:
    return EmbroideryProject.model_validate(
        {**vars(empty_project), "design": design, "stitch_plan": plan}
    )
