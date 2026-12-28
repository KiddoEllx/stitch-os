"""Immutable generation settings and command fragment contracts."""

from dataclasses import dataclass
from enum import StrEnum
from typing import Annotated, Self

from pydantic import Field, StrictBool, StrictInt, model_validator

from app.domain.common import Length, Number, Value
from app.domain.geometry import BoundingBox, Point2D
from app.domain.parameters import RunningStitchParameters, TripleRunningParameters
from app.domain.plan import Stitch
from app.geometry.precision import MAX_POINTS

Parameters = RunningStitchParameters | TripleRunningParameters


class Distribution(StrEnum):
    BALANCED = "BALANCED"
    FIXED_INTERVAL = "FIXED_INTERVAL"


class RunningOptions(Value):
    minimum_stitch_length_mm: Annotated[Number, Field(ge=0)] = 0
    maximum_stitch_length_mm: Length | None = None
    maximum_curve_deviation_mm: Length = 0.05
    corner_detection_angle_deg: Annotated[Number, Field(ge=0, le=180)] = 45
    preserve_corners: StrictBool = True
    adaptive_sampling: StrictBool = True
    stitch_distribution_mode: Distribution = Distribution.BALANCED
    redistribute_short_stitches: StrictBool = True
    strict_minimum: StrictBool = False
    reverse_direction: StrictBool = False
    nearest_endpoint: StrictBool = False
    projection_limit_mm: Annotated[Number, Field(ge=0)] = 0
    maximum_generated_stitches: Annotated[StrictInt, Field(ge=1, le=MAX_POINTS)] = 100_000

    @model_validator(mode="after")
    def compatible(self) -> Self:
        maximum = self.maximum_stitch_length_mm
        if maximum is not None and self.minimum_stitch_length_mm > maximum:
            raise ValueError("minimum exceeds maximum")
        if self.nearest_endpoint and self.reverse_direction:
            raise ValueError("choose nearest entry or explicit reversal")
        return self


class Status(StrEnum):
    SUCCESS = "SUCCESS"
    WARNING = "WARNING"
    ERROR = "ERROR"


class Severity(StrEnum):
    INFO = "INFO"
    WARNING = "WARNING"
    ERROR = "ERROR"


@dataclass(frozen=True, slots=True)
class Diagnostic:
    code: str
    severity: Severity
    message: str
    source_object_id: str | None = None
    stitch_index: int | None = None
    measured_mm: float | None = None
    constraint_mm: float | None = None


class Conflict(ValueError):
    """Abort a fragment without exposing partial commands."""

    def __init__(
        self,
        code: str,
        message: str,
        index: int | None = None,
        measured: float | None = None,
        constraint: float | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.index = index
        self.measured = measured
        self.constraint = constraint


@dataclass(frozen=True, slots=True)
class RunningStatistics:
    stitch_count: int
    single_stitch_count: int
    movement_length_mm: float
    path_length_mm: float
    minimum_length_mm: float
    maximum_length_mm: float
    average_length_mm: float
    detected_corners: int
    preserved_corners: int
    short_stitch_warnings: int
    bounds: BoundingBox
    initial_position: Point2D
    final_position: Point2D
    deviation_bound_mm: float


@dataclass(frozen=True, slots=True)
class RunningStitchResult:
    status: Status
    parameters: Parameters | None
    options: RunningOptions
    source_object_id: str | None
    source_revision: int | None
    thread_id: str | None
    diagnostics: tuple[Diagnostic, ...]
    initial_position: Point2D | None = None
    final_position: Point2D | None = None
    commands: tuple[Stitch, ...] = ()
    statistics: RunningStatistics | None = None
