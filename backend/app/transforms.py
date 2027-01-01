"""Immutable object edits for the desktop's known generation profile."""

from math import atan2, degrees, isfinite
from typing import Literal

from app.domain.common import Identifier, Length, Number, Revision, Value
from app.domain.design import EmbroideryDesign, EmbroideryObject
from app.domain.geometry import (
    LineSegment,
    ManualStitchPath,
    Path,
    Point2D,
    Polyline,
    SatinColumn,
    VectorPath,
)
from app.domain.parameters import (
    ManualStitchParameters,
    RunningStitchParameters,
    SatinStitchParameters,
    TatamiFillParameters,
    TripleRunningParameters,
)
from app.engines.plan_review import EditSource
from app.engines.satin_stitch import prepare
from app.geometry import Affine, PathMeasure, reverse_path
from app.geometry.primitives import axis, distance
from app.properties import NONE


class Transform(Value):
    source: EditSource
    revision: Revision
    object_ids: tuple[Identifier, ...]
    # SVG column order, in Y-up millimeters.
    matrix: tuple[Number, Number, Number, Number, Number, Number]


class DrawingTarget(Value):
    layer_id: Identifier
    thread_id: Identifier


class NewRunning(DrawingTarget):
    stitch_length_mm: Length


class PathEdit(Value):
    source: EditSource
    revision: Revision
    target: NewRunning | DrawingTarget | Identifier
    path: VectorPath | SatinColumn | ManualStitchPath | Literal["reverse", "swap"] | Point2D


def _new_path(edit: PathEdit, target: DrawingTarget, number: int) -> EmbroideryObject:
    path = edit.path
    key = f"path-{number}"
    if isinstance(target, NewRunning):
        if not isinstance(path, VectorPath):
            raise ValueError("Running requires a vector path.")
        return EmbroideryObject(
            id=key,
            name=f"Running path {number}",
            source_geometry=path,
            thread_id=target.thread_id,
            parameters=RunningStitchParameters(stitch_length_mm=target.stitch_length_mm),
        )
    if isinstance(path, ManualStitchPath):
        return EmbroideryObject(
            id=key,
            name=f"Manual stitches {number}",
            thread_id=target.thread_id,
            parameters=ManualStitchParameters(path=path),
        )
    if isinstance(path, SatinColumn):
        return EmbroideryObject(
            id=key,
            name=f"Satin column {number}",
            thread_id=target.thread_id,
            source_geometry=path,
            parameters=SatinStitchParameters(
                spacing_mm=0.25,
                maximum_stitch_length_mm=7,
                pull_compensation_mm=0,
                underlay=NONE,
            ),
        )
    raise ValueError("Choose Manual Stitch or draw both Satin rails.")


def _anchors(path: Path) -> tuple[Point2D, ...]:
    if isinstance(path, Polyline):
        return path.points
    starts = tuple(s.start for s in path.segments)
    return starts if path.closed else (*starts, path.segments[-1].end)


def _moved_hints(
    obj: EmbroideryObject, old: Path, new: Path
) -> tuple[Point2D | None, Point2D | None]:
    """Keep sewing starts valid on an edited path. A start on an anchor follows it."""
    if obj.entry is None and obj.exit is None:
        return None, None
    if old.closed != new.closed:
        # Ends of an open path and the seam of a closed one do not correspond.
        return None, None
    anchors = _anchors(new)
    if not new.closed:
        return obj.entry and anchors[0], obj.exit and anchors[-1]
    # Both hints of a closed path mark the same seam.
    seam = obj.entry or obj.exit
    assert seam is not None
    before = _anchors(old)
    index = next((i for i, p in enumerate(before) if p.coincides(seam)), None)
    if index is not None and len(anchors) == len(before):
        seam = anchors[index]
    elif not PathMeasure(new).closest(seam).point.coincides(seam):
        # The anchor was deleted or the outline redrawn.
        seam = min(anchors, key=lambda p: distance(p, seam))
    return obj.entry and seam, obj.exit and seam


def _replace_path(obj: EmbroideryObject, edit: PathEdit) -> EmbroideryObject:
    path = edit.path
    old = obj.geometry
    if isinstance(obj.parameters, ManualStitchParameters) and isinstance(
        path, ManualStitchPath
    ):
        return obj.model_copy(update={"parameters": ManualStitchParameters(path=path)})
    if isinstance(old, SatinColumn):
        if isinstance(path, SatinColumn):
            return obj.model_copy(update={"source_geometry": path})
        if path in ("reverse", "swap") and not old.left_rail.closed:
            a, b = old.left_rail, old.right_rail
            if prepare(old).right_reversed:
                b = reverse_path(b)
            if path == "swap":
                column = SatinColumn(
                    left_rail=b,
                    right_rail=a,
                    guides=tuple(LineSegment(start=g.end, end=g.start) for g in old.guides),
                )
            else:
                column = SatinColumn(
                    left_rail=reverse_path(a),
                    right_rail=reverse_path(b),
                    guides=old.guides[::-1],
                )
            return obj.model_copy(update={"source_geometry": column})
    if isinstance(
        obj.parameters, (RunningStitchParameters, TripleRunningParameters)
    ) and isinstance(old, (Polyline, VectorPath)):
        if isinstance(path, VectorPath):
            entry, leave = _moved_hints(obj, old, path)
            return obj.model_copy(
                update={"source_geometry": path, "entry": entry, "exit": leave}
            )
        if path == "reverse" and not old.closed:
            return obj.model_copy(
                update={
                    "source_geometry": reverse_path(old),
                    "entry": obj.exit,
                    "exit": obj.entry,
                }
            )
        if isinstance(path, Point2D) and old.closed:
            return obj.model_copy(update={"entry": path, "exit": path})
    raise ValueError("Choose a compatible Running path, Manual Stitch path or Satin column.")


def edit_path(edit: PathEdit) -> EmbroideryDesign:
    design = edit.source.design
    if design.revision != edit.revision:
        raise ValueError("Stale path edit. Check the design revision.")
    target = edit.target
    for i, layer in enumerate(design.layers):
        if not layer.visible or layer.locked:
            continue
        objects = list(layer.objects)
        if isinstance(target, DrawingTarget):
            if layer.id != target.layer_id:
                continue
            ids = {obj.id for group in design.layers for obj in group.objects}
            number = 1
            while f"path-{number}" in ids:
                number += 1
            objects.append(_new_path(edit, target, number))
        else:
            for j, obj in enumerate(objects):
                if obj.id != target or obj.locked or not obj.visible:
                    continue
                objects[j] = _replace_path(obj, edit)
                if objects[j] == obj:
                    return design
                break
            else:
                continue
        layers = list(design.layers)
        layers[i] = layer.model_copy(update={"objects": tuple(objects)})
        return design.revised(layers=tuple(layers))
    raise ValueError("Choose a visible, unlocked layer or path.")


def transform_object(obj: EmbroideryObject, mapping: Affine) -> EmbroideryObject:
    shape = mapping.apply(obj.geometry)
    settings = obj.parameters
    if isinstance(settings, TatamiFillParameters) and (
        mapping.a,
        mapping.b,
        mapping.c,
        mapping.d,
    ) != (1, 0, 0, 1):
        u = axis(settings.angle_deg)
        angle = degrees(
            atan2(mapping.c * u.x + mapping.d * u.y, mapping.a * u.x + mapping.b * u.y)
        )
        # A tiny negative angle may round to exactly 360 after normalization.
        normalized = angle % 360
        settings = settings.model_copy(
            update={"angle_deg": 0 if normalized == 360 else normalized}
        )
    if isinstance(shape, ManualStitchPath):
        settings = settings.model_copy(update={"path": shape})
    return obj.model_copy(
        update={
            "source_geometry": None if isinstance(shape, ManualStitchPath) else shape,
            "parameters": settings,
            "entry": mapping.apply(obj.entry) if obj.entry else None,
            "exit": mapping.apply(obj.exit) if obj.exit else None,
        }
    )


def transformed(edit: Transform) -> EmbroideryDesign:
    design = edit.source.design
    if edit.revision != design.revision:
        raise ValueError("Stale transform. Check the design revision.")
    ids = set(edit.object_ids)
    eligible = {
        obj.id
        for layer in design.layers
        if layer.visible and not layer.locked
        for obj in layer.objects
        if obj.visible and not obj.locked
    }
    if not ids or not ids <= eligible or len(ids) != len(edit.object_ids):
        raise ValueError("Select visible, unlocked objects in this design.")
    a, c, b, d, tx, ty = edit.matrix
    det = a * d - b * c
    if not isfinite(det) or abs(det) < 1e-12:
        raise ValueError("Transform would collapse the selection.")
    mapping = Affine(a, b, c, d, tx, ty)
    if mapping == Affine():
        return design
    layers = tuple(
        layer.model_copy(
            update={
                "objects": tuple(
                    transform_object(obj, mapping) if obj.id in ids else obj
                    for obj in layer.objects
                )
            }
        )
        for layer in design.layers
    )
    if layers == design.layers:
        return design
    return design.revised(layers=layers)
