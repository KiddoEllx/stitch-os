"""Absolute, machine-independent instructions. No command generation or encoding."""

from collections import Counter
from typing import Annotated, Literal, Self

from pydantic import Field, StrictBool, model_validator

from .common import Count, Identifier, Metadata, Ordered, Revision, SchemaVersion, Value
from .design import EmbroideryDesign
from .geometry import Point2D
from .threads import ThreadPalette


class Stitch(Value):
    kind: Literal["STITCH"] = "STITCH"
    target: Point2D


class Jump(Value):
    kind: Literal["JUMP"] = "JUMP"
    target: Point2D


class Trim(Value):
    kind: Literal["TRIM"] = "TRIM"


class ColorChange(Value):
    kind: Literal["COLOR_CHANGE"] = "COLOR_CHANGE"
    thread_id: Identifier


class Stop(Value):
    kind: Literal["STOP"] = "STOP"


class End(Value):
    kind: Literal["END"] = "END"


Command = Annotated[
    Stitch | Jump | Trim | ColorChange | Stop | End, Field(discriminator="kind")
]


class PlanStatistics(Value):
    total_commands: Count
    stitches: Count
    jumps: Count
    trims: Count
    color_changes: Count
    stops: Count


class StitchPlan(Value):
    schema_version: SchemaVersion
    id: Identifier
    source_design_id: Identifier
    source_revision: Revision
    initial_position: Point2D
    initial_thread_id: Identifier
    commands: Ordered[Command] = ()
    finalized: StrictBool
    generation_metadata: Metadata | None = None

    @model_validator(mode="after")
    def termination(self) -> Self:
        for i, command in enumerate(self.commands):
            if isinstance(command, End):
                if not self.finalized:
                    raise ValueError(f"commands[{i}]: a draft cannot contain END")
                if i != len(self.commands) - 1:
                    raise ValueError(f"commands[{i}]: END must occur once, last")
        if self.finalized and (not self.commands or not isinstance(self.commands[-1], End)):
            raise ValueError("finalized plan requires a final END")
        return self

    def validate_threads(self, palette: ThreadPalette) -> None:
        ids = palette.ids
        if self.initial_thread_id not in ids:
            raise ValueError(
                f"initial_thread_id {self.initial_thread_id!r} missing from palette"
            )
        for i, command in enumerate(self.commands):
            if isinstance(command, ColorChange) and command.thread_id not in ids:
                raise ValueError(f"commands[{i}]: unknown thread {command.thread_id!r}")

    def is_outdated(self, design: EmbroideryDesign) -> bool:
        return self.source_design_id != design.id or self.source_revision != design.revision

    @property
    def statistics(self) -> PlanStatistics:
        counts = Counter(command.kind for command in self.commands)
        return PlanStatistics(
            total_commands=len(self.commands),
            stitches=counts["STITCH"],
            jumps=counts["JUMP"],
            trims=counts["TRIM"],
            color_changes=counts["COLOR_CHANGE"],
            stops=counts["STOP"],
        )
