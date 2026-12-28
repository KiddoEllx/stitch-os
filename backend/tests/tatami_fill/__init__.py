"""Shared deterministic Tatami fixtures in millimeters."""

from app.domain.geometry import (
    CubicBezierSegment,
    Point2D,
    PolygonGeometry,
    Polyline,
    VectorPath,
)
from app.domain.parameters import Stagger, TatamiFillParameters, Underlay, UnderlayLayer
from app.engines.tatami_fill import FillFragment, TatamiOptions


def pt(x: float, y: float = 0) -> Point2D:
    return Point2D(x=x, y=y)


def ring(*coords: tuple[float, float]) -> Polyline:
    return Polyline(points=tuple(pt(x, y) for x, y in coords), closed=True)


def box(
    x: float = 0, y: float = 0, w: float = 20, h: float = 10, holes: tuple[Polyline, ...] = ()
) -> PolygonGeometry:
    return PolygonGeometry(
        exterior=ring((x, y), (x + w, y), (x + w, y + h), (x, y + h)), holes=holes
    )


def holed() -> PolygonGeometry:
    return box(holes=(box(8, 3, 4, 4).exterior,))


def circle() -> VectorPath:
    k = 5.522847498307936
    pts = [
        pt(10),
        pt(10, k),
        pt(k, 10),
        pt(0, 10),
        pt(-k, 10),
        pt(-10, k),
        pt(-10),
        pt(-10, -k),
        pt(-k, -10),
        pt(0, -10),
        pt(k, -10),
        pt(10, -k),
        pt(10),
    ]
    return VectorPath(
        closed=True,
        segments=tuple(
            CubicBezierSegment(
                start=pts[i], control1=pts[i + 1], control2=pts[i + 2], end=pts[i + 3]
            )
            for i in range(0, 12, 3)
        ),
    )


def params(
    angle: float = 0,
    spacing: float = 1,
    length: float = 4,
    comp: float = 0,
    stagger: Stagger | None = None,
) -> TatamiFillParameters:
    return TatamiFillParameters(
        row_spacing_mm=spacing,
        stitch_length_mm=length,
        angle_deg=angle,
        pull_compensation_mm=comp,
        stagger=stagger,
        underlay=Underlay(layers=(UnderlayLayer(kind="NONE"),)),
    )


def opts(**kwargs: object) -> TatamiOptions:
    return TatamiOptions(maximum_stitch_length_mm=4, row_phase_mm=0.5, **kwargs)


def points(f: FillFragment) -> list[Point2D]:
    assert f.final_position == f.commands[-1].target
    assert all(c.kind == "STITCH" for c in f.commands)
    return [f.initial_position, *(c.target for c in f.commands)]
