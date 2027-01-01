"""Satin request settings and immutable results. Distances in millimeters."""

from dataclasses import dataclass
from typing import TYPE_CHECKING, Annotated, Literal, Self

from pydantic import Field, StrictBool, StrictInt, model_validator

from app.domain.common import Length, Number, Value
from app.domain.geometry import BoundingBox, Point2D
from app.domain.parameters import SatinStitchParameters
from app.domain.plan import Stitch
from app.engines.running_stitch.models import Diagnostic, Status
from app.geometry.precision import MAX_POINTS

if TYPE_CHECKING:
    from .column import Correspondence

Rail = Literal["LEFT", "RIGHT"]
Nonnegative = Annotated[Number, Field(ge=0)]


class SatinOptions(Value):
    spacing_convention: Literal["PASS", "SAME_SIDE"] = "PASS"
    minimum_preferred_stitch_length_mm: Nonnegative = 0
    maximum_curve_deviation_mm: Length = 0.01
    guide_projection_tolerance_mm: Nonnegative = 0.01
    rail_alignment_mode: Literal["AUTO", "AS_AUTHORED", "REVERSE_RIGHT"] = "AUTO"
    allow_tapered_ends: StrictBool = False
    starting_rail: Rail = "LEFT"
    reverse_direction: StrictBool = False
    closed_column_seam: Annotated[Number, Field(ge=0, lt=1)] = 0
    adaptive_density_enabled: StrictBool = False
    minimum_pitch_ratio: Annotated[Number, Field(gt=0, le=1)] = 0.75
    maximum_pitch_ratio: Annotated[Number, Field(ge=1)] = 1.25
    short_stitch_control_enabled: StrictBool = False
    short_stitch_threshold_mm: Length | None = None
    retraction_fraction: Annotated[Number, Field(gt=0, lt=0.5)] = 0.25
    split_strategy: Literal["UNIFORM", "STAGGERED"] = "UNIFORM"
    maximum_generated_stitches: Annotated[StrictInt, Field(ge=1, le=MAX_POINTS)] = 100_000

    @model_validator(mode="after")
    def check_threshold(self) -> Self:
        if self.short_stitch_threshold_mm is not None and not self.short_stitch_control_enabled:
            raise ValueError("Enable short stitch control to set its threshold")
        return self


DEFAULTS = SatinOptions()


@dataclass(frozen=True, slots=True)
class SatinDiagnostic(Diagnostic):
    rail: Rail | None = None
    along_mm: float | None = None


class Failure(ValueError):
    def __init__(
        self,
        code: str,
        message: str,
        *,
        rail: Rail | None = None,
        along: float | None = None,
        index: int | None = None,
        measured: float | None = None,
        constraint: float | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.rail = rail
        self.along = along
        self.index = index
        self.measured = measured
        self.constraint = constraint


@dataclass(frozen=True, slots=True)
class Spacing:
    count: int
    minimum_mm: float
    maximum_mm: float
    average_mm: float


@dataclass(frozen=True, slots=True)
class SatinStatistics:
    stitch_count: int
    traversal_count: int
    additional_split_count: int
    minimum_length_mm: float
    maximum_length_mm: float
    average_length_mm: float
    movement_length_mm: float
    left_length_mm: float
    right_length_mm: float
    centerline_length_mm: float
    minimum_width_mm: float
    maximum_width_mm: float
    average_width_mm: float
    reference_pitch_mm: float
    reference_advances: Spacing
    left_pitch: Spacing | None
    right_pitch: Spacing | None
    left_edge_pitch: Spacing | None
    right_edge_pitch: Spacing | None
    maximum_turn_deg: float
    shortened_penetrations: int
    compensated_positions: int
    quality_warnings: int
    bounds: BoundingBox
    initial_position: Point2D
    final_position: Point2D


@dataclass(frozen=True, slots=True)
class SatinStitchResult:
    status: Status
    parameters: SatinStitchParameters | None
    options: SatinOptions
    source_object_id: str | None
    source_revision: int | None
    thread_id: str | None
    diagnostics: tuple[SatinDiagnostic, ...]
    initial_position: Point2D | None = None
    final_position: Point2D | None = None
    commands: tuple[Stitch, ...] = ()
    statistics: SatinStatistics | None = None
    correspondence: "Correspondence | None" = None
    # Sewn before `commands`, from `underlay_start` to `initial_position`.
    underlay_start: Point2D | None = None
    underlay: tuple[Stitch, ...] = ()
