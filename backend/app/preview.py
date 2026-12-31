"""Regenerable workspace examples and read-only review of schema 1 plans."""

from dataclasses import asdict
from math import cos, radians, sin
from typing import Literal

from pydantic import ValidationError

from app.domain.common import Revision, Value
from app.domain.design import EmbroideryDesign, EmbroideryLayer, EmbroideryObject
from app.domain.geometry import (
    ManualStitchPath,
    Path,
    Point2D,
    PolygonGeometry,
    Polyline,
    SatinColumn,
)
from app.domain.parameters import (
    RunningStitchParameters,
    SatinStitchParameters,
    TatamiFillParameters,
)
from app.domain.plan import StitchPlan
from app.domain.serialization import deserialize_project
from app.domain.threads import EmbroideryThread, ThreadColor, ThreadPalette
from app.engines import running_stitch, satin_stitch, tatami_fill
from app.engines.plan_review import (
    MAX_COMMANDS,
    EditSource,
    Outline,
    Profile,
    Target,
    check_plan,
)
from app.engines.plan_review import PlanSnapshot as Preview
from app.engines.plan_review import states as states
from app.engines.stitch_sequence import SequenceOptions, SequenceResult, sequence
from app.geometry.bounds import bounds, from_points
from app.layers import LayerEdit, edit_layers
from app.properties import (
    NONE,
    TATAMI_MAX_MM,
    PropertyEdit,
    edit_properties,
    fill_boundary,
    tatami_object,
)
from app.threads import ThreadEdit, edit_threads
from app.transforms import PathEdit, Transform, edit_path, transformed

MAX_BYTES = 12 * 1024 * 1024

# Generator settings shared by both editor profiles. Tatami resolves phase to half the row
# spacing and distribution from the object's stagger in TatamiOptions.resolve.
RUNNING = running_stitch.RunningOptions()
SATIN = satin_stitch.SatinOptions()
TATAMI = tatami_fill.TatamiOptions(maximum_stitch_length_mm=TATAMI_MAX_MM)
# Files store these options and must match them on reopening. Never edit a published
# profile. Add another one instead.
SEQUENCING: dict[Profile, SequenceOptions] = {
    "workspace-v1": SequenceOptions(),
    "workspace-v2": SequenceOptions(tie_in=True, tie_off=True),
}


class ProfileEdit(Value):
    source: EditSource
    revision: Revision
    profile: Profile


def _paths(obj: EmbroideryObject) -> tuple[Path | ManualStitchPath, ...]:
    shape = obj.geometry
    if isinstance(shape, PolygonGeometry):
        return (shape.exterior, *shape.holes)
    if isinstance(shape, SatinColumn):
        return (shape.left_rail, shape.right_rail)
    return (shape,)


def preview(
    design: EmbroideryDesign,
    plan: StitchPlan | None,
    result: SequenceResult | None = None,
    *,
    project_name: str | None = None,
    profile: Profile | None = None,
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
        edit_source=EditSource(profile=profile, design=design) if profile else None,
        outlines=tuple(
            Outline(
                thread_id=obj.thread_id,
                path=path,
                target=Target(
                    object_id=obj.id,
                    bounds=from_points(path.positions)
                    if isinstance(path, ManualStitchPath)
                    else bounds(path),
                    filled=isinstance(obj.geometry, PolygonGeometry),
                    can_fill=True if fill_boundary(obj) else None,
                )
                if profile and not (layer.locked or obj.locked)
                else None,
            )
            for layer in design.layers
            if layer.visible
            for obj in layer.objects
            if obj.visible
            for path in _paths(obj)
        ),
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
    view = preview(project.design, project.stitch_plan, project_name=project.name)
    # Imports can show the saved hierarchy without granting a regeneration profile.
    fields = {"id": True, "name": True, "visible": True, "locked": True}
    objects = {**fields, "thread_id": True, "parameters": {"stitch_type"}}
    layers = [
        layer.model_dump(mode="json", include={**fields, "objects": {"__all__": objects}})
        for layer in project.design.layers
    ]
    return view.model_copy(update={"review_layers": layers})


def _thread(key: str, name: str, color: str) -> EmbroideryThread:
    return EmbroideryThread(id=key, name=name, color=ThreadColor.from_hex(color))


def _ring(*coords: tuple[float, float], closed: bool = True) -> Polyline:
    return Polyline(points=tuple(Point2D(x=x, y=y) for x, y in coords), closed=closed)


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
        [tatami_object(shape, 1, "A")],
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
        tatami_object(
            PolygonGeometry(exterior=_star(15, 10.8), holes=(_star(6.8, 4.7),)), 0.47, "I3"
        )
    )
    return _design("zellige", "Zellige star", threads, objects)


def example(kind: Literal["motif", "hole", "line"]) -> Preview:
    if kind == "line":
        line = EmbroideryObject(
            id="line",
            name="Running line",
            thread_id="A",
            source_geometry=_ring((0, 0), (20, 0), closed=False),
            parameters=RunningStitchParameters(stitch_length_mm=2.5),
        )
        return build_example(
            _design("line", "Running line", (_thread("A", "Gold", "#FFBE58"),), [line])
        )
    return build_example(motif() if kind == "motif" else reference())


def regenerate(
    edit: Transform
    | PathEdit
    | LayerEdit
    | PropertyEdit
    | ThreadEdit
    | ProfileEdit
    | EditSource,
) -> Preview | EditSource | None:
    if isinstance(edit, EditSource):
        return _regenerated(edit.design, edit.profile)
    if isinstance(edit, ProfileEdit):
        design = edit.source.design
        if edit.revision != design.revision:
            raise ValueError("Stale lock stitch edit. Check the design revision.")
        if edit.profile == edit.source.profile:
            return None
        return _regenerated(design.revised(), edit.profile)
    if isinstance(edit, ThreadEdit):
        design = edit_threads(edit)
    elif isinstance(edit, PropertyEdit):
        design = edit_properties(edit)
    elif isinstance(edit, LayerEdit):
        design = edit_layers(edit)
    else:
        design = edit_path(edit) if isinstance(edit, PathEdit) else transformed(edit)
    if design is edit.source.design:
        return None
    return _regenerated(design, edit.source.profile)


def _regenerated(design: EmbroideryDesign, profile: Profile) -> Preview | EditSource:
    if not design.palette.threads or len(design.palette.threads) > 1024:
        raise ValueError("A workspace requires 1 to 1,024 threads.")
    if not any(
        obj.visible for layer in design.layers if layer.visible for obj in layer.objects
    ):
        return EditSource(profile=profile, design=design)
    return build_example(design, profile)


def build_example(design: EmbroideryDesign, profile: Profile = "workspace-v1") -> Preview:
    """Run every visible object at this revision with the profile's sequencing options."""
    results = []
    for obj in (
        obj for layer in design.layers if layer.visible for obj in layer.objects if obj.visible
    ):
        if isinstance(obj.geometry, ManualStitchPath):
            # The sequencer reads authored positions directly from this revision.
            continue
        if isinstance(obj.parameters, TatamiFillParameters):
            result = tatami_fill.generate(
                obj,
                source_revision=design.revision,
                options=TATAMI,
            )
        elif isinstance(obj.parameters, SatinStitchParameters):
            result = satin_stitch.generate(obj, source_revision=design.revision, options=SATIN)
        else:
            result = running_stitch.generate(
                obj, source_revision=design.revision, options=RUNNING
            )
        if result.status == "ERROR":
            detail = "; ".join(d.message for d in result.diagnostics[:3])
            if isinstance(obj.parameters, SatinStitchParameters):
                detail = detail.replace("guides", "direction rungs").replace("guide ", "rung ")
            raise ValueError(f"{obj.name}: " + detail)
        results.append(result)
    sequenced = sequence(design, results, options=SEQUENCING[profile])
    if not sequenced.plan:
        raise ValueError(
            "Sequence failed. " + "; ".join(d.message for d in sequenced.diagnostics[:3])
        )
    return preview(design, sequenced.plan, sequenced, profile=profile)
