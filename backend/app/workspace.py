"""Durable workspace boundary. Files contain source and a checked plan, never UI state."""

import json
from collections.abc import Container
from hashlib import sha256

from pydantic import ValidationError

from app.domain.plan import StitchPlan
from app.domain.serialization import parse_document
from app.engines.plan_review import MAX_COMMANDS, EditSource, PlanSnapshot, Profile
from app.preview import RUNNING, SATIN, SEQUENCING, TATAMI, regenerate

MAX_WORKSPACE = 16 * 1024 * 1024


def _document(data: bytes) -> dict:
    if len(data) > MAX_WORKSPACE:
        raise ValueError("Workspace exceeds 16 MiB.")
    try:
        doc = parse_document(data)
    except (ValueError, RecursionError) as exc:
        raise ValueError("Invalid UTF-8 JSON workspace.") from exc
    if not isinstance(doc, dict):
        raise ValueError("Expected a STITCH OS workspace.")
    return doc


def _options(profile: Profile) -> dict:
    return {
        "running": RUNNING.model_dump(mode="json"),
        "satin": SATIN.model_dump(mode="json"),
        "tatami": TATAMI.model_dump(mode="json"),
        "sequencing": SEQUENCING[profile].model_dump(mode="json"),
    }


def _same(left: object, right: object) -> bool:
    # JSON equality with distinct boolean and number types (True == 1 in Python).
    if isinstance(left, dict) and isinstance(right, dict):
        return left.keys() == right.keys() and all(_same(left[k], right[k]) for k in left)
    if isinstance(left, list) and isinstance(right, list):
        return len(left) == len(right) and all(
            _same(a, b) for a, b in zip(left, right, strict=True)
        )
    if isinstance(left, float) and type(right) is int:
        return left == right
    return type(left) is type(right) and left == right


def _validate(source: EditSource, plan: StitchPlan | None) -> None:
    if not 1 <= len(source.design.palette.threads) <= 1024:
        raise ValueError("A workspace requires 1 to 1,024 threads.")
    if source.design.revision >= 2**53:
        raise ValueError("Design revision exceeds the viewer's integer precision.")
    if plan:
        if not plan.finalized or plan.is_outdated(source.design):
            raise ValueError("Expected the finalized plan for this source revision.")
        plan.validate_threads(source.design.palette)
    elif any(
        obj.visible for layer in source.design.layers if layer.visible for obj in layer.objects
    ):
        raise ValueError("Absent plan does not match the visible source.")


def _check(source: EditSource, plan: StitchPlan) -> None:
    _validate(source, plan)
    regenerated = regenerate(source)
    if not isinstance(regenerated, PlanSnapshot) or regenerated.plan != plan:
        raise ValueError("Saved plan does not match the regenerated workspace.")


def _reopen(source: EditSource, plan: StitchPlan | None) -> PlanSnapshot | EditSource:
    """The source is authoritative. Replace a valid plan from another engine version."""
    _validate(source, plan)
    view = regenerate(source)
    assert view is not None
    if plan is None:
        return view
    if not isinstance(view, PlanSnapshot):
        # Visibility belongs to the source, so no engine change explains this plan.
        raise ValueError("Saved plan does not match the hidden source.")
    if view.plan == plan:
        return view
    return view.model_copy(update={"saved_stitches": plan.statistics.stitches})


def _parts(snapshot: bytes) -> tuple[EditSource, StitchPlan | None]:
    doc = _document(snapshot)
    if "plan" in doc:
        view = PlanSnapshot.model_validate(doc)
        if view.edit_source is None:
            raise ValueError("Legacy projects are read-only.")
        source, plan = view.edit_source, view.plan
    else:
        source, plan = EditSource.model_validate(doc), None
    return source, plan


def _encode(source: EditSource, plan: StitchPlan | None) -> bytes:
    return json.dumps(
        {
            "workspace_version": 1,
            "source": source.model_dump(mode="json"),
            "options": _options(source.profile),
            "stitch_plan": plan.model_dump(mode="json") if plan else None,
        },
        ensure_ascii=False,
        allow_nan=False,
        separators=(",", ":"),
    ).encode()


def workspace_size(snapshot: bytes) -> int:
    """Measure the exact UTF-8 serialization, without generating or publishing a plan."""
    source, plan = _parts(snapshot)
    _validate(source, plan)
    return len(_encode(source, plan))


def serialize_workspace(snapshot: bytes, *, generated: Container[bytes] = ()) -> bytes:
    """Only reuse generation for snapshots produced by this backend."""
    source, plan = _parts(snapshot)
    if plan is None or sha256(snapshot).digest() in generated:
        _validate(source, plan)
    else:
        _check(source, plan)
    data = _encode(source, plan)
    if len(data) > MAX_WORKSPACE:
        raise ValueError("Workspace exceeds 16 MiB.")
    return data


def open_workspace(data: bytes) -> PlanSnapshot | EditSource:
    doc = _document(data)
    if not _same(doc.get("workspace_version"), 1):
        raise ValueError("Unsupported workspace version. Expected .stitchos version 1.")
    raw_source = doc.get("source")
    profile = raw_source.get("profile") if isinstance(raw_source, dict) else None
    if (
        doc.keys() != {"workspace_version", "source", "options", "stitch_plan"}
        or not isinstance(profile, str)
        or profile not in SEQUENCING
        or not _same(doc["options"], _options(profile))
    ):
        raise ValueError("Incomplete or unsupported workspace settings.")
    raw = doc["stitch_plan"]
    commands = raw.get("commands") if isinstance(raw, dict) else None
    if isinstance(commands, list) and len(commands) > MAX_COMMANDS:
        raise ValueError(f"Viewer limit is {MAX_COMMANDS:,} commands.")
    try:
        source = EditSource.model_validate(raw_source)
        plan = StitchPlan.model_validate(raw) if raw is not None else None
    except ValidationError as exc:
        raise ValueError("Invalid workspace source, references or plan.") from exc
    # Require every durable field, including default-valued and optional settings.
    if not _same(source.model_dump(mode="json"), raw_source) or (
        plan and not _same(plan.model_dump(mode="json"), raw)
    ):
        raise ValueError("Incomplete workspace source or plan.")
    return _reopen(source, plan)
