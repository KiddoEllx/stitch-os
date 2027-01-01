"""Sequencing contracts. Provenance stays outside the schema 1 plan."""

from dataclasses import dataclass
from typing import Annotated, Literal, Self

from pydantic import Field, StrictBool, StrictInt, model_validator

from app.domain.common import Identifier, Length, Ordered, Value
from app.domain.geometry import BoundingBox, Point2D
from app.domain.plan import StitchPlan
from app.engines.running_stitch import Diagnostic, RunningStitchResult, Status
from app.engines.satin_stitch import SatinStitchResult
from app.engines.tatami_fill import TatamiFillResult
from app.geometry.precision import MAX_POINTS

Generated = RunningStitchResult | SatinStitchResult | TatamiFillResult


@dataclass(frozen=True, slots=True)
class BoundResult:
    result: Generated
    source_object_id: str
    source_revision: int
    thread_id: str


class SequenceOptions(Value):
    initial_position: Point2D | None = None
    initial_thread_id: Identifier | None = None
    trim_excluded: StrictBool = True
    trim_disconnected: StrictBool = True
    trim_unknown: StrictBool = True
    trim_color_change: StrictBool = True
    trim_threshold_mm: Length | None = None
    maximum_jump_length_mm: Length | None = None
    final_trim: StrictBool = False
    tie_in: StrictBool = False
    tie_off: StrictBool = False
    tie_length_mm: Length = 0.5
    maximum_tie_stitch_length_mm: Length | None = None
    strict_ties: StrictBool = False
    stop_after: Ordered[Identifier] = ()
    skip_empty_fills: StrictBool = False
    maximum_source_stitches: Annotated[StrictInt, Field(gt=0, le=MAX_POINTS)] = 100_000
    maximum_total_commands: Annotated[StrictInt, Field(gt=0, le=2 * MAX_POINTS)] = 500_000

    @model_validator(mode="after")
    def distinct_stops(self) -> Self:
        if len(set(self.stop_after)) != len(self.stop_after):
            raise ValueError("Specify each STOP boundary once")
        return self

    @classmethod
    def diagnostic(cls) -> Self:
        """Explicit unprotected travel for examining gaps and float warnings."""
        return cls(
            trim_excluded=False,
            trim_disconnected=False,
            trim_unknown=False,
            trim_color_change=False,
        )


DEFAULTS = SequenceOptions()


@dataclass(frozen=True, slots=True)
class Source:
    object_id: str
    revision: int
    thread_id: str
    ordinal: int
    region_id: int | None = None
    row_id: int | None = None
    interval_id: int | None = None


Role = Literal[
    "UNDERLAY", "SOURCE", "TIE_IN", "TIE_OFF", "JUMP", "TRIM", "COLOR_CHANGE", "STOP", "END"
]


@dataclass(frozen=True, slots=True)
class CommandRange:
    start: int
    stop: int
    role: Role
    source: Source


@dataclass(frozen=True, slots=True)
class SequenceDiagnostic(Diagnostic):
    fragment_ordinal: int | None = None
    region_id: int | None = None
    row_id: int | None = None
    interval_id: int | None = None
    command_index: int | None = None


@dataclass(frozen=True, slots=True)
class SequenceStatistics:
    fragment_count: int
    original_stitches: int
    tie_stitches: int
    original_length_mm: float
    tie_length_mm: float
    travel_mm: float
    logical_jumps: int
    jumps: int
    trims: int
    color_changes: int
    stops: int
    ends: int
    total_commands: int
    initial_position: Point2D
    final_position: Point2D
    final_thread_id: str
    thread_attached: bool
    stitched_bounds: BoundingBox
    movement_bounds: BoundingBox
    warning_count: int
    underlay_stitches: int
    underlay_length_mm: float


@dataclass(frozen=True, slots=True)
class SequenceResult:
    status: Status
    options: SequenceOptions
    diagnostics: tuple[Diagnostic, ...]
    plan: StitchPlan | None = None
    provenance: tuple[CommandRange, ...] = ()
    statistics: SequenceStatistics | None = None
