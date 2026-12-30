"""Atomic edits to the ordered layer and object collections."""

from typing import Literal
from uuid import uuid4

from app.domain.common import Identifier, Revision, Text, Value, unique_ids
from app.domain.design import EmbroideryDesign, EmbroideryLayer, EmbroideryObject
from app.engines.plan_review import EditSource


class LayerEdit(Value):
    source: EditSource
    revision: Revision
    action: Literal["create", "rename", "duplicate", "delete", "visibility", "lock", "move"]
    layer_id: Identifier | None = None
    object_ids: tuple[Identifier, ...] = ()
    name: Text | None = None
    destination_id: Identifier | None = None
    before_id: Identifier | None = None


def _index(items: list, before: str | None) -> int:
    if before is None:
        return len(items)
    for i, item in enumerate(items):
        if item.id == before:
            return i
    raise ValueError("Choose an insertion point outside the moving selection.")


def _copy(obj: EmbroideryObject) -> EmbroideryObject:
    return obj.model_copy(update={"id": uuid4().hex, "name": f"{obj.name} copy"})


def _change(edit: LayerEdit, item: EmbroideryLayer | EmbroideryObject) -> dict:
    if edit.action == "rename":
        return {"name": edit.name}
    if edit.action == "visibility":
        return {"visible": not item.visible}
    if edit.action == "lock":
        return {"locked": not item.locked}
    raise ValueError("Invalid layer operation.")


def edit_layers(edit: LayerEdit) -> EmbroideryDesign:
    design = edit.source.design
    if design.revision != edit.revision:
        raise ValueError("Stale layer edit. Check the design revision.")
    action = edit.action
    if (action in ("create", "rename")) != (edit.name is not None):
        raise ValueError("Supply a name only for creation or renaming.")
    if (action == "move" and bool(edit.object_ids)) != (edit.destination_id is not None):
        raise ValueError("Object moves require a destination layer.")
    if action != "move" and edit.before_id is not None:
        raise ValueError("Only moves take an insertion point.")
    layers = list(design.layers)
    if action == "create":
        if edit.layer_id or edit.object_ids:
            raise ValueError("A new layer takes no selection.")
        layers.append(EmbroideryLayer(id=uuid4().hex, name=edit.name))
    elif edit.layer_id:
        if edit.object_ids:
            raise ValueError("Choose either a layer or objects.")
        i = _index(layers, edit.layer_id)
        layer = layers[i]
        if layer.locked and action != "lock":
            raise ValueError("Unlock the layer first.")
        if action in ("move", "delete", "duplicate") and any(o.locked for o in layer.objects):
            raise ValueError("Unlock the objects in this layer first.")
        if action == "move":
            layers.pop(i)
            layers.insert(_index(layers, edit.before_id), layer)
        elif action == "delete":
            layers.pop(i)
            if not layers:
                layers.append(EmbroideryLayer(id=uuid4().hex, name="Layer 1"))
        elif action == "duplicate":
            layers.insert(
                i + 1,
                layer.model_copy(
                    update={
                        "id": uuid4().hex,
                        "name": f"{layer.name} copy",
                        "objects": tuple(_copy(o) for o in layer.objects),
                    }
                ),
            )
        else:
            layers[i] = layer.model_copy(update=_change(edit, layer))
    else:
        unique_ids(edit.object_ids, "selection")
        ids = set(edit.object_ids)
        if not ids or (len(ids) > 1 and action not in ("move", "delete", "duplicate")):
            raise ValueError("Choose a valid object selection.")
        moving = []
        for i, layer in enumerate(layers):
            objects = []
            for obj in layer.objects:
                if obj.id not in ids:
                    objects.append(obj)
                    continue
                if layer.locked or (obj.locked and action != "lock"):
                    raise ValueError("Unlock the layer and selected objects first.")
                moving.append(obj)
                if action == "duplicate":
                    objects.extend((obj, _copy(obj)))
                elif action not in ("delete", "move"):
                    objects.append(obj.model_copy(update=_change(edit, obj)))
            layers[i] = layer.model_copy(update={"objects": tuple(objects)})
        if len(moving) != len(ids):
            raise ValueError("Unknown object selection.")
        if action == "move":
            i = _index(layers, edit.destination_id)
            layer = layers[i]
            if layer.locked or not layer.visible:
                raise ValueError("Choose a visible unlocked destination.")
            objects = list(layer.objects)
            at = _index(objects, edit.before_id)
            objects[at:at] = moving
            layers[i] = layer.model_copy(update={"objects": tuple(objects)})
    if tuple(layers) == design.layers:
        return design
    return design.revised(layers=tuple(layers))
