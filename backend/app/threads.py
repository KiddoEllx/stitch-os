"""Session palette edits and stable-ID object assignments."""

from typing import Literal
from uuid import uuid4

from app.domain.common import Identifier, Revision, Text, Value, unique_ids
from app.domain.design import EmbroideryDesign
from app.domain.threads import EmbroideryThread, ThreadColor, ThreadPalette
from app.engines.plan_review import EditSource


class ThreadDetails(Value):
    name: Text
    color: ThreadColor
    manufacturer: Text | None = None
    catalog_number: Text | None = None


class ThreadEdit(Value):
    source: EditSource
    revision: Revision
    active_id: Identifier
    thread_action: Literal["create", "duplicate", "edit", "fork", "delete", "assign"]
    thread_id: Identifier | None = None
    details: ThreadDetails | None = None
    object_ids: tuple[Identifier, ...] = ()


def edit_threads(edit: ThreadEdit) -> EmbroideryDesign:
    design = edit.source.design
    action = edit.thread_action
    if edit.revision != design.revision:
        raise ValueError("Stale palette edit.")
    if edit.active_id not in design.palette.ids:
        raise ValueError("Choose an active drawing thread.")
    if (action == "assign") != bool(edit.object_ids):
        raise ValueError("Only assignments require a nonempty selection.")
    if (action in ("create", "edit", "fork")) != (edit.details is not None):
        raise ValueError("Check thread name and color.")
    unique_ids(edit.object_ids, "selected object")
    threads = list(design.palette.threads)
    target = edit.thread_id
    selected = set(edit.object_ids)
    if action == "create":
        if target is not None:
            raise ValueError("New thread IDs are generated automatically.")
        threads.append(EmbroideryThread(id=uuid4().hex, **edit.details.model_dump()))
    else:
        index = next((i for i, t in enumerate(threads) if t.id == target), None)
        if index is None:
            raise ValueError("Thread no longer exists.")
        thread = threads[index]
        if action == "duplicate":
            threads.append(
                thread.model_copy(update={"id": uuid4().hex, "name": f"{thread.name} copy"})
            )
        elif action == "delete":
            if target == edit.active_id:
                raise ValueError("Choose another drawing thread before deleting this one.")
            threads.pop(index)
        elif action in ("edit", "fork"):
            updated = thread.model_copy(update=edit.details.model_dump(exclude_unset=True))
            if action == "fork":
                target = uuid4().hex
                threads.append(updated.model_copy(update={"id": target}))
            else:
                threads[index] = updated
    if len(threads) > 1024:
        raise ValueError("The workspace supports up to 1,024 threads.")

    layers = []
    assigned = 0
    for layer in design.layers:
        objects = []
        for obj in layer.objects:
            locked = layer.locked or obj.locked
            editable = not locked and layer.visible and obj.visible
            uses_thread = obj.thread_id == edit.thread_id
            if uses_thread and action == "delete":
                raise ValueError("Referenced threads cannot be deleted, even when hidden.")
            if uses_thread and action == "edit" and locked:
                raise ValueError("Locked objects use this thread. Create a new thread instead.")
            if obj.id in selected or (action == "fork" and uses_thread and editable):
                if not editable:
                    raise ValueError("Select only visible, unlocked objects and layers.")
                selected.discard(obj.id)
                obj = obj.model_copy(update={"thread_id": target})
                assigned += 1
            objects.append(obj)
        layers.append(layer.model_copy(update={"objects": tuple(objects)}))
    if selected or (action == "fork" and not assigned):
        raise ValueError("No matching editable objects.")
    palette = ThreadPalette(threads=threads)
    if palette == design.palette and tuple(layers) == design.layers:
        return design
    return design.revised(palette=palette, layers=layers)
