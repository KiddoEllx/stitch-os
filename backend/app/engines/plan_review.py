"""Validated, positioned plan shared by preview and file encoding."""

from collections.abc import Iterator
from math import hypot, isfinite
from typing import Literal

from app.domain.common import Count, Identifier, Revision, Text, Value
from app.domain.design import EmbroideryDesign, EmbroideryHoop
from app.domain.geometry import BoundingBox, ManualStitchPath, Path, Point2D
from app.domain.plan import ColorChange, Jump, Stitch, StitchPlan, Trim
from app.domain.threads import ThreadPalette

MAX_COMMANDS = 150_000


# v1 sews without ties. v2 differs only by adding tie-ins and tie-offs.
Profile = Literal["workspace-v1", "workspace-v2"]


class EditSource(Value):
    profile: Profile
    design: EmbroideryDesign


class Target(Value):
    object_id: Identifier
    bounds: BoundingBox
    filled: bool
    can_fill: bool | None = None


class Outline(Value):
    thread_id: Identifier
    path: Path | ManualStitchPath
    target: Target | None = None


class PlanSnapshot(Value):
    design_id: Identifier
    name: Text
    revision: Revision
    project_name: Text | None = None
    hoop: EmbroideryHoop | None = None
    palette: ThreadPalette
    plan: StitchPlan
    provenance: list[dict] | None = None
    diagnostics: list[dict]
    outlines: tuple[Outline, ...] = ()
    edit_source: EditSource | None = None
    review_layers: list[dict] | None = None
    # Set only on opening a file whose saved stitches differ from the regenerated plan.
    saved_stitches: Count | None = None


def states(plan: StitchPlan) -> Iterator[tuple[Point2D, str, bool, int, int]]:
    """Replay saved commands without assuming access to transient generator output."""
    pos = plan.initial_position
    thread = plan.initial_thread_id
    attached = False
    stitches = moves = 0
    yield pos, thread, attached, stitches, moves
    for i, c in enumerate(plan.commands, 1):
        if isinstance(c, (Stitch, Jump)):
            d = hypot(c.target.x - pos.x, c.target.y - pos.y)
            if not d or not isfinite(d):
                raise ValueError(f"Invalid movement at command {i}. Check the source plan.")
            pos = c.target
            moves += 1
            if isinstance(c, Stitch):
                attached = True
                stitches += 1
        elif isinstance(c, Trim):
            if not attached:
                raise ValueError(f"TRIM without attached thread at command {i}.")
            attached = False
        elif isinstance(c, ColorChange):
            if c.thread_id == thread:
                raise ValueError(f"Redundant color change at command {i}.")
            thread = c.thread_id
            attached = False
        yield pos, thread, attached, stitches, moves


def check_plan(snapshot: PlanSnapshot) -> None:
    plan = snapshot.plan
    if snapshot.edit_source:
        design = snapshot.edit_source.design
        if design.id != snapshot.design_id or design.revision != snapshot.revision:
            raise ValueError("Stale source. Regenerate the plan for the current design.")
    if (
        not plan.finalized
        or plan.source_design_id != snapshot.design_id
        or plan.source_revision != snapshot.revision
    ):
        raise ValueError("Draft or stale plan. Open a finalized plan for the current revision.")
    if snapshot.revision >= 2**53:
        raise ValueError("Design revision exceeds the viewer's integer precision.")
    if len(plan.commands) > MAX_COMMANDS or len(snapshot.palette.threads) > 1024:
        raise ValueError("Choose a plan with up to 150,000 commands and 1,024 threads.")
    plan.validate_threads(snapshot.palette)
    for pos, _, _, stitches, _ in states(plan):
        if max(abs(pos.x), abs(pos.y)) > 1e9:
            raise ValueError("Coordinates outside the viewer range of ±1 billion mm.")
        has_stitches = stitches > 0
    if not has_stitches:
        raise ValueError("Empty plan. Choose a design with sewn stitches.")
