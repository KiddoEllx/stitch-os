"""Transient Tatami settings and independent, absolute command fragments."""

from dataclasses import dataclass
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import Field, StrictBool, StrictInt

from app.domain.common import Length, Number, Value
from app.domain.geometry import BoundingBox, LineSegment, Point2D, PolygonGeometry
from app.domain.parameters import Stagger, TatamiFillParameters, UnderlayType
from app.domain.plan import Stitch
from app.engines.running_stitch.models import Conflict, Diagnostic, Status
from app.geometry.precision import DEFAULT_DEVIATION_MM, MAX_POINTS, MAX_SCANLINES
from app.geometry.primitives import ORIGIN


class StaggerMode(StrEnum):
    NONE = "NONE"
    HALF_STAGGER = "HALF_STAGGER"
    THIRD_STAGGER = "THIRD_STAGGER"
    QUARTER_STAGGER = "QUARTER_STAGGER"
    CUSTOM_REPEAT = "CUSTOM_REPEAT"


_PRESETS = {
    StaggerMode.HALF_STAGGER: 2,
    StaggerMode.THIRD_STAGGER: 3,
    StaggerMode.QUARTER_STAGGER: 4,
}


def stagger_pattern(mode: StaggerMode, *, custom: Stagger | None = None) -> Stagger | None:
    """Resolve a named pattern to the existing serializable schema."""
    mode = StaggerMode(mode)
    if mode == StaggerMode.CUSTOM_REPEAT:
        if custom is None:
            raise ValueError("CUSTOM_REPEAT requires a Stagger")
        return Stagger.model_validate(custom)
    if custom is not None:
        raise ValueError("Only CUSTOM_REPEAT takes custom settings")
    if mode == StaggerMode.NONE:
        return None
    n = _PRESETS[mode]
    return Stagger(offset_fraction=1 / n, cycle_rows=n)


class TatamiOptions(Value):
    origin: Point2D = ORIGIN
    row_phase_mm: Number | None = None
    distribution_mode: Literal["BALANCED", "FIXED_INTERVAL", "GLOBAL_STAGGER_GRID"] | None = (
        None
    )
    maximum_stitch_length_mm: Length | None = None
    minimum_preferred_stitch_length_mm: Annotated[Number, Field(ge=0)] = 0
    maximum_curve_deviation_mm: Length = DEFAULT_DEVIATION_MM
    alternate_row_direction: StrictBool = True
    reverse_start: StrictBool = False
    edge_inset_mm: Annotated[Number, Field(ge=0)] = 0
    short_stitch_control_enabled: StrictBool = True
    maximum_preferred_row_spacing_mm: Length | None = None
    maximum_generated_rows: Annotated[StrictInt, Field(ge=1, le=MAX_SCANLINES)] = MAX_SCANLINES
    maximum_generated_fragments: Annotated[StrictInt, Field(ge=1, le=MAX_POINTS // 2)] = 100_000
    maximum_generated_stitches: Annotated[StrictInt, Field(ge=1, le=MAX_POINTS)] = 100_000

    def resolve(self, p: TatamiFillParameters) -> "TatamiOptions":
        mode = self.distribution_mode or ("GLOBAL_STAGGER_GRID" if p.stagger else "BALANCED")
        if p.stagger and mode != "GLOBAL_STAGGER_GRID":
            raise Conflict(
                "INVALID_STAGGER_CONFIGURATION", "Use GLOBAL_STAGGER_GRID with stagger"
            )
        if (
            self.maximum_stitch_length_mm is not None
            and p.stitch_length_mm > self.maximum_stitch_length_mm
        ):
            raise Conflict("INVALID_STITCH_LENGTH", "Target exceeds the hard maximum")
        if self.minimum_preferred_stitch_length_mm > p.stitch_length_mm:
            raise Conflict("INVALID_STITCH_LENGTH", "Minimum preference exceeds the target")
        phase = self.row_phase_mm
        return self.model_copy(
            update=dict(
                distribution_mode=mode,
                row_phase_mm=p.row_spacing_mm / 2 if phase is None else phase,
            )
        )


DEFAULTS = TatamiOptions()


@dataclass(frozen=True, slots=True)
class FillDiagnostic(Diagnostic):
    region_id: int | None = None
    row_id: int | None = None
    interval_id: int | None = None


@dataclass(frozen=True, slots=True)
class FillFragment:
    region_id: int
    row_id: int
    interval_id: int
    interval: LineSegment
    initial_position: Point2D
    commands: tuple[Stitch, ...]

    @property
    def final_position(self) -> Point2D:
        return self.commands[-1].target


@dataclass(frozen=True, slots=True)
class FillRow:
    row_id: int
    offset_mm: float
    stagger_mm: float
    reversed: bool
    fragments: tuple[FillFragment, ...]


@dataclass(frozen=True, slots=True)
class UnderlayFragment:
    """One continuous run. The region indexes underlay_regions, before compensation."""

    region_id: int
    kind: UnderlayType
    initial_position: Point2D
    commands: tuple[Stitch, ...]


@dataclass(frozen=True, slots=True)
class FillStatistics:
    row_count: int
    interval_count: int
    fragment_count: int
    stitch_count: int
    represented_regions: int
    unrepresented_regions: int
    original_area_mm2: float
    effective_area_mm2: float
    original_bounds: BoundingBox
    effective_bounds: BoundingBox | None
    movement_length_mm: float
    minimum_length_mm: float | None
    maximum_length_mm: float | None
    average_length_mm: float | None
    stitches_per_mm: float | None
    average_row_spacing_mm: float | None
    maximum_row_gap_mm: float | None
    requested_stitch_length_mm: float
    angle_deg: float
    stagger: Stagger | None
    short_stitch_count: int
    adjusted_stitch_count: int
    quality_warnings: int
    bounds: BoundingBox | None


@dataclass(frozen=True, slots=True)
class TatamiFillResult:
    status: Status
    parameters: TatamiFillParameters | None
    options: TatamiOptions
    source_object_id: str | None
    source_revision: int | None
    thread_id: str | None
    diagnostics: tuple[FillDiagnostic, ...]
    rows: tuple[FillRow, ...] = ()
    effective_regions: tuple[PolygonGeometry, ...] = ()
    statistics: FillStatistics | None = None
    # Sewn in this order before every row. Statistics describe the rows only.
    underlay: tuple[UnderlayFragment, ...] = ()
    underlay_regions: tuple[PolygonGeometry, ...] = ()

    @property
    def fragments(self) -> tuple[FillFragment, ...]:
        return tuple(f for row in self.rows for f in row.fragments)
