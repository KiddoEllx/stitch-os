"""Stable UTF-8 JSON for the project boundary. No file system or database access."""

import json
from typing import NoReturn

from .project import EmbroideryProject


def _unique_object(pairs: list[tuple[str, object]]) -> dict[str, object]:
    result: dict[str, object] = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate JSON key {key!r}")
        result[key] = value
    return result


def _invalid_number(token: str) -> NoReturn:
    raise ValueError(f"invalid JSON number {token}")


def serialize_project(project: EmbroideryProject) -> str:
    # Recheck even trusted Python copies before writing a durable representation.
    project = EmbroideryProject.model_validate(project)
    return json.dumps(
        project.model_dump(mode="json", exclude_none=True),
        sort_keys=True,
        ensure_ascii=False,
        allow_nan=False,
        separators=(",", ":"),
    )


def parse_document(data: str | bytes) -> object:
    if isinstance(data, bytes):
        data = data.decode("utf-8")
    return json.loads(data, object_pairs_hook=_unique_object, parse_constant=_invalid_number)


def deserialize_project(
    data: str | bytes, *, maximum_commands: int | None = None
) -> EmbroideryProject:
    document = parse_document(data)
    if maximum_commands is not None and isinstance(document, dict):
        plan = document.get("stitch_plan")
        commands = plan.get("commands") if isinstance(plan, dict) else None
        if isinstance(commands, list) and len(commands) > maximum_commands:
            raise ValueError(f"Viewer limit is {maximum_commands:,} commands.")
    return EmbroideryProject.model_validate(document)
