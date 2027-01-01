"""Sparse, atomic stitch setting changes for the regenerable workspace."""

from typing import Literal
from uuid import uuid4

from pydantic import StrictBool

from app.domain.common import Identifier, Length, Number, Revision, Value, unique_ids
from app.domain.design import EmbroideryDesign, EmbroideryObject
from app.domain.geometry import PolygonGeometry, Polyline, VectorPath
from app.domain.parameters import (
    RunningStitchParameters,
    SatinStitchParameters,
    SplitSettings,
    Stagger,
    TatamiFillParameters,
    TripleRunningParameters,
    Underlay,
    UnderlayLayer,
    UnderlayType,
)
from app.engines.plan_review import EditSource
from app.geometry.polygons import validate_polygon

NONE = Underlay(layers=(UnderlayLayer(kind="NONE"),))
TATAMI_MAX_MM = 4


class UnderlayPatch(Value):
    """Unset values keep those of the object's existing layer of the same kind."""

    kind: UnderlayType
    stitch_length_mm: Length | None = None
    spacing_mm: Length | None = None
    inset_mm: Length | None = None


class PropertyPatch(Value):
    stitch_type: Literal["RUNNING", "TRIPLE_RUNNING"] | None = None
    stitch_length_mm: Length | None = None
    same_side_spacing_mm: Length | None = None
    maximum_stitch_length_mm: Length | None = None
    split: SplitSettings | None = None
    pull_compensation_mm: Number | None = None
    row_spacing_mm: Length | None = None
    angle_deg: Number | None = None
    stagger: Stagger | None = None
    underlay: tuple[UnderlayPatch, ...] | None = None


class PropertyEdit(Value):
    source: EditSource
    revision: Revision
    object_ids: tuple[Identifier, ...]
    properties: PropertyPatch
    create_tatami: StrictBool = False


def tatami_object(
    shape: PolygonGeometry,
    spacing: float,
    thread: str,
    *,
    key: str = "tatami",
    name: str = "Tatami",
) -> EmbroideryObject:
    return EmbroideryObject(
        id=key,
        name=name,
        thread_id=thread,
        source_geometry=shape,
        parameters=TatamiFillParameters(
            row_spacing_mm=spacing,
            stitch_length_mm=TATAMI_MAX_MM,
            angle_deg=0,
            pull_compensation_mm=0,
            underlay=NONE,
        ),
    )


def fill_boundary(obj: EmbroideryObject) -> PolygonGeometry | None:
    path = obj.geometry
    if not isinstance(obj.parameters, (RunningStitchParameters, TripleRunningParameters)):
        return None
    if not isinstance(path, (Polyline, VectorPath)) or not path.closed:
        return None
    try:
        boundary = PolygonGeometry(exterior=path)
        return None if validate_polygon(boundary) else boundary
    except (ValueError, ArithmeticError):
        # A usable running path need not define a usable region.
        return None


def _underlay(old: Underlay, layers: tuple[UnderlayPatch, ...] | None) -> dict:
    known = {layer.kind: layer.model_dump() for layer in old.layers}
    merged = []
    for layer in layers or ():
        changes = layer.model_dump(exclude_unset=True)
        if None in changes.values():
            raise ValueError("Underlay values must be positive lengths.")
        merged.append({**known.get(layer.kind, {}), **changes})
    return {"layers": merged}


def _patch(obj: EmbroideryObject, patch: PropertyPatch) -> EmbroideryObject:
    p = obj.parameters
    changes = patch.model_dump(exclude_unset=True)
    if "underlay" in changes:
        if not isinstance(p, (SatinStitchParameters, TatamiFillParameters)):
            raise ValueError("Underlay is available on Satin and Tatami only.")
        changes["underlay"] = _underlay(p.underlay, patch.underlay)
    if isinstance(p, (RunningStitchParameters, TripleRunningParameters)):
        kind = changes.pop("stitch_type", p.stitch_type)
        if kind == "RUNNING":
            p = RunningStitchParameters(stitch_length_mm=p.stitch_length_mm)
        elif kind == "TRIPLE_RUNNING" and isinstance(p, RunningStitchParameters):
            p = TripleRunningParameters(stitch_length_mm=p.stitch_length_mm, repeat_count=3)
        elif kind != p.stitch_type:
            raise ValueError("Choose Running or Triple Running.")
    elif isinstance(p, SatinStitchParameters):
        if "same_side_spacing_mm" in changes:
            if not patch.same_side_spacing_mm:
                raise ValueError("Same-side spacing must be positive.")
            changes.pop("same_side_spacing_mm")
            changes["spacing_mm"] = patch.same_side_spacing_mm / 2
    elif isinstance(p, TatamiFillParameters):
        if patch.stitch_length_mm and patch.stitch_length_mm > TATAMI_MAX_MM:
            raise ValueError("Tatami stitch length must be at most 4 mm.")
    else:
        raise ValueError("Unsupported stitch type.")
    # The concrete parameter model rejects incompatible keys and checks dependent limits.
    updated = type(p).model_validate({**p.model_dump(), **changes})
    return obj.model_copy(update={"parameters": updated})


def edit_properties(edit: PropertyEdit) -> EmbroideryDesign:
    design = edit.source.design
    if edit.revision != design.revision:
        raise ValueError("Stale stitch properties.")
    unique_ids(edit.object_ids, "selected object")
    remaining = set(edit.object_ids)
    if not remaining or (
        edit.create_tatami and (len(remaining) != 1 or edit.properties.model_fields_set)
    ):
        raise ValueError("Choose one outline for a Tatami copy or select objects to edit.")
    layers = []
    kinds = set()
    for layer in design.layers:
        objects = []
        for obj in layer.objects:
            if obj.id in remaining:
                remaining.remove(obj.id)
                if layer.locked or obj.locked or not (layer.visible and obj.visible):
                    raise ValueError(
                        "Select visible, unlocked objects on visible, unlocked layers."
                    )
                kinds.add(obj.stitch_type)
                if edit.create_tatami:
                    boundary = fill_boundary(obj)
                    if boundary is None:
                        raise ValueError("Choose a simple closed Running outline.")
                    objects.append(
                        tatami_object(
                            boundary,
                            1,
                            obj.thread_id,
                            key=uuid4().hex,
                            name=f"Tatami · {obj.name}",
                        )
                    )
                else:
                    obj = _patch(obj, edit.properties)
            objects.append(obj)
        layers.append(layer.model_copy(update={"objects": tuple(objects)}))
    if remaining:
        raise ValueError("Selection no longer exists.")
    if len(kinds) > 1 and edit.properties.pull_compensation_mm is not None:
        raise ValueError("Satin and Tatami use different compensation conventions.")
    return design if tuple(layers) == design.layers else design.revised(layers=layers)
