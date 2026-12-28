"""Read-only examples and state validation for finalized schema 1 plans."""

from dataclasses import asdict
from math import cos, radians, sin
from typing import Literal

from pydantic import ValidationError

from app.domain.design import EmbroideryDesign, EmbroideryLayer, EmbroideryObject
from app.domain.geometry import Point2D, PolygonGeometry, Polyline, SatinColumn
from app.domain.parameters import (
    RunningStitchParameters,
    SatinStitchParameters,
    TatamiFillParameters,
    Underlay,
    UnderlayLayer,
)
from app.domain.plan import StitchPlan
from app.domain.serialization import deserialize_project
from app.domain.threads import EmbroideryThread, ThreadColor, ThreadPalette
from app.engines import running_stitch, satin_stitch, tatami_fill
from app.engines.plan_review import MAX_COMMANDS, check_plan
from app.engines.plan_review import PlanSnapshot as Preview
from app.engines.plan_review import states as states
from app.engines.stitch_sequence import SequenceResult, sequence

MAX_BYTES = 12 * 1024 * 1024
NONE = Underlay(layers=(UnderlayLayer(kind="NONE"),))


def preview(
    design: EmbroideryDesign,
    plan: StitchPlan | None,
    result: SequenceResult | None = None,
    *,
    project_name: str | None = None,
) -> Preview:
    if not plan:
        raise ValueError("No stitch plan. Choose a project with a finalized plan.")
    snapshot = Preview(
        project_name=project_name,
        hoop=design.hoop,
        design_id=design.id,
        name=design.name,
        revision=design.revision,
        palette=design.palette,
        plan=plan,
        provenance=[asdict(b) for b in result.provenance] if result else None,
        diagnostics=[asdict(d) for d in result.diagnostics] if result else [],
    )

    check_plan(snapshot)
    return snapshot


def open_project(data: bytes) -> Preview:
    if len(data) > MAX_BYTES:
        raise ValueError("Choose a project JSON up to 12 MiB.")
    try:
        project = deserialize_project(data, maximum_commands=MAX_COMMANDS)
    except ValidationError as exc:
        if exc.error_count() > 100:
            raise ValueError("Too many invalid fields. Check the schema 1 project.") from exc
        reason = str(exc.errors(include_input=False, include_context=False, include_url=False))
        if "schema_version" in reason:
            raise ValueError(
                "Unsupported project or plan version. Open schema 1 JSON."
            ) from exc
        if "thread" in reason:
            raise ValueError("Check the project palette and referenced thread IDs.") from exc
        if "revision" in reason:
            raise ValueError("Plan revision does not match this design.") from exc
        raise ValueError(
            "Invalid schema 1 project. Check design, plan commands and END."
        ) from exc
    except (ValueError, RecursionError) as exc:
        if str(exc).startswith("Viewer limit"):
            raise
        raise ValueError("Invalid JSON. Open a UTF-8 STITCH OS project file.") from exc
    return preview(project.design, project.stitch_plan, project_name=project.name)


def _thread(key: str, name: str, color: str) -> EmbroideryThread:
    return EmbroideryThread(id=key, name=name, color=ThreadColor.from_hex(color))


def _ring(*coords: tuple[float, float], closed: bool = True) -> Polyline:
    return Polyline(points=tuple(Point2D(x=x, y=y) for x, y in coords), closed=closed)


def _fill(shape: PolygonGeometry, spacing: float, thread: str) -> EmbroideryObject:
    return EmbroideryObject(
        id="tatami",
        name="Tatami",
        thread_id=thread,
        source_geometry=shape,
        parameters=TatamiFillParameters(
            row_spacing_mm=spacing,
            stitch_length_mm=4,
            angle_deg=0,
            pull_compensation_mm=0,
            underlay=NONE,
        ),
    )


def _design(
    key: str, name: str, threads: tuple[EmbroideryThread, ...], objects: list[EmbroideryObject]
) -> EmbroideryDesign:
    return EmbroideryDesign(
        id=key,
        name=name,
        revision=1,
        palette=ThreadPalette(threads=threads),
        layers=(EmbroideryLayer(id="pattern", name="Pattern", objects=tuple(objects)),),
    )


def reference(hole: bool = True) -> EmbroideryDesign:
    shape = PolygonGeometry(
        exterior=_ring((0, 0), (20, 0), (20, 10), (0, 10)),
        holes=(_ring((8, 3), (12, 3), (12, 7), (8, 7)),) if hole else (),
    )
    return _design(
        "reference",
        "Protected central hole" if hole else "Solid rectangle",
        (_thread("A", "Turquoise", "#50E2CB"),),
        [_fill(shape, 1, "A")],
    )


def _polar(angle: float, r: float) -> tuple[float, float]:
    return r * cos(radians(angle)), r * sin(radians(angle))


def _star(outer: float, inner: float) -> Polyline:
    return _ring(*(_polar(i * 22.5, inner if i % 2 else outer) for i in range(16)))


def motif() -> EmbroideryDesign:
    threads = (
        _thread("G1", "Gold · Running", "#FFBE58"),
        _thread("T2", "Teal · Satin", "#39DAC5"),
        _thread("I3", "Ivory · Tatami", "#FFF1CD"),
    )
    objects = []

    def outline(key: str, path: Polyline) -> None:
        objects.append(
            EmbroideryObject(
                id=key,
                name="Running outline",
                thread_id="G1",
                source_geometry=path,
                parameters=RunningStitchParameters(stitch_length_mm=1.8),
            )
        )

    outline("star", _star(43, 28))
    outline("border", _star(41.5, 27))
    for i in range(8):
        a = i * 45
        outline(
            f"kite-{i}",
            _ring(_polar(a, 31), _polar(a + 11, 23), _polar(a, 17), _polar(a - 11, 23)),
        )
        outline(
            f"tile-{i}",
            _ring(_polar(a, 27), _polar(a + 5, 23), _polar(a, 20), _polar(a - 5, 23)),
        )
        outline(
            f"spoke-{i}",
            _ring(
                _polar(a + 22.5, 24),
                _polar(a + 32, 17),
                _polar(a + 22.5, 13),
                _polar(a + 13, 17),
            ),
        )
    for i in range(8):
        a = i * 45

        def rail(tip: float, base: float, angle: float = a) -> Polyline:
            return _ring(
                _polar(angle - 19, base),
                _polar(angle, tip),
                _polar(angle + 19, base),
                closed=False,
            )

        objects.append(
            EmbroideryObject(
                id=f"satin-{i}",
                name="Satin band",
                thread_id="T2",
                source_geometry=SatinColumn(left_rail=rail(38.5, 26), right_rail=rail(33, 22)),
                parameters=SatinStitchParameters(
                    spacing_mm=0.26,
                    maximum_stitch_length_mm=7,
                    pull_compensation_mm=0,
                    underlay=NONE,
                ),
            )
        )
    objects.append(
        _fill(PolygonGeometry(exterior=_star(15, 10.8), holes=(_star(6.8, 4.7),)), 0.47, "I3")
    )
    return _design("zellige", "Zellige star", threads, objects)


def example(kind: Literal["motif", "hole"]) -> Preview:
    return build_example(motif() if kind == "motif" else reference())


def build_example(design: EmbroideryDesign) -> Preview:
    results = []
    for obj in design.layers[0].objects:
        if isinstance(obj.parameters, TatamiFillParameters):
            result = tatami_fill.generate(
                obj,
                source_revision=design.revision,
                options=tatami_fill.TatamiOptions(
                    maximum_stitch_length_mm=4,
                    distribution_mode="BALANCED",
                    row_phase_mm=obj.parameters.row_spacing_mm / 2,
                ),
            )
        elif isinstance(obj.parameters, SatinStitchParameters):
            result = satin_stitch.generate(obj, source_revision=design.revision)
        else:
            result = running_stitch.generate(obj, source_revision=design.revision)
        results.append(result)
    sequenced = sequence(design, results)
    if not sequenced.plan:
        raise RuntimeError(str(sequenced.diagnostics))
    return preview(design, sequenced.plan, sequenced)
