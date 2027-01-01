"""Editable stitch intent. All distances in mm and angles in degrees."""

from enum import StrEnum
from typing import Annotated, Literal, Self

from pydantic import (
    Field,
    SerializerFunctionWrapHandler,
    StrictInt,
    model_serializer,
    model_validator,
)

from .common import Length, Number, Ordered, Value
from .geometry import ManualStitchPath


class StitchType(StrEnum):
    RUNNING = "RUNNING"
    TRIPLE_RUNNING = "TRIPLE_RUNNING"
    SATIN = "SATIN"
    TATAMI_FILL = "TATAMI_FILL"
    ZIGZAG = "ZIGZAG"
    MANUAL = "MANUAL"


class UnderlayType(StrEnum):
    NONE = "NONE"
    CENTER_RUN = "CENTER_RUN"
    EDGE_RUN = "EDGE_RUN"
    ZIGZAG = "ZIGZAG"
    TATAMI = "TATAMI"


class UnderlayLayer(Value):
    kind: UnderlayType
    stitch_length_mm: Length | None = None
    spacing_mm: Length | None = None
    inset_mm: Length | None = None

    @model_validator(mode="after")
    def settings(self) -> Self:
        if (self.stitch_length_mm is None) != (self.kind == UnderlayType.NONE):
            raise ValueError("each active layer requires stitch_length_mm, NONE forbids it")
        rows = self.kind in (UnderlayType.ZIGZAG, UnderlayType.TATAMI)
        if rows != (self.spacing_mm is not None):
            raise ValueError("spacing_mm is required only for ZIGZAG or TATAMI underlay")
        if self.kind == UnderlayType.NONE and self.inset_mm is not None:
            raise ValueError("NONE forbids inset_mm")
        return self

    @model_serializer(mode="wrap")
    def omit_absent_inset(self, handler: SerializerFunctionWrapHandler) -> dict[str, object]:
        # Files saved before insets existed lack this key and must keep their exact bytes.
        data = handler(self)
        if self.inset_mm is None:
            data.pop("inset_mm", None)
        return data


class Underlay(Value):
    layers: Annotated[Ordered[UnderlayLayer], Field(min_length=1)]

    @model_validator(mode="after")
    def exclusive_none(self) -> Self:
        if len(self.layers) > 1 and any(
            layer.kind == UnderlayType.NONE for layer in self.layers
        ):
            raise ValueError("NONE must be the only underlay layer")
        return self


class SplitSettings(Value):
    maximum_piece_length_mm: Length


class Stagger(Value):
    offset_fraction: Annotated[Number, Field(gt=0, lt=1)]
    cycle_rows: Annotated[StrictInt, Field(ge=2)]


class RunningStitchParameters(Value):
    stitch_type: Literal[StitchType.RUNNING] = StitchType.RUNNING
    stitch_length_mm: Length


class TripleRunningParameters(Value):
    stitch_type: Literal[StitchType.TRIPLE_RUNNING] = StitchType.TRIPLE_RUNNING
    stitch_length_mm: Length
    repeat_count: Annotated[StrictInt, Field(ge=3)]

    @model_validator(mode="after")
    def forward_finish(self) -> Self:
        if self.repeat_count % 2 == 0:
            raise ValueError("repeat_count counts all traversals and must be odd")
        return self


class SatinStitchParameters(Value):
    stitch_type: Literal[StitchType.SATIN] = StitchType.SATIN
    spacing_mm: Length
    maximum_stitch_length_mm: Length
    pull_compensation_mm: Number
    underlay: Underlay
    split: SplitSettings | None = None

    @model_validator(mode="after")
    def split_limit(self) -> Self:
        if self.split and self.split.maximum_piece_length_mm > self.maximum_stitch_length_mm:
            raise ValueError("split piece length exceeds maximum_stitch_length_mm")
        return self


class TatamiFillParameters(Value):
    stitch_type: Literal[StitchType.TATAMI_FILL] = StitchType.TATAMI_FILL
    row_spacing_mm: Length
    stitch_length_mm: Length
    angle_deg: Annotated[Number, Field(ge=0, lt=360)]
    stagger: Stagger | None = None
    pull_compensation_mm: Number
    underlay: Underlay


class ZigzagParameters(Value):
    stitch_type: Literal[StitchType.ZIGZAG] = StitchType.ZIGZAG
    width_mm: Length
    spacing_mm: Length


class ManualStitchParameters(Value):
    stitch_type: Literal[StitchType.MANUAL] = StitchType.MANUAL
    path: ManualStitchPath


StitchParameters = Annotated[
    RunningStitchParameters
    | TripleRunningParameters
    | SatinStitchParameters
    | TatamiFillParameters
    | ZigzagParameters
    | ManualStitchParameters,
    Field(discriminator="stitch_type"),
]
