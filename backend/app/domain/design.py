"""Editable design snapshots and their cross-reference invariants."""

from enum import StrEnum
from typing import Annotated, Self

from pydantic import Field, StrictBool, model_validator

from .common import Identifier, Length, Metadata, Ordered, Revision, Text, Value, unique_ids
from .geometry import (
    ManualStitchPath,
    Point2D,
    PolygonGeometry,
    Polyline,
    SatinColumn,
    VectorPath,
)
from .parameters import ManualStitchParameters, StitchParameters, StitchType
from .threads import ThreadPalette


class HoopShape(StrEnum):
    RECTANGULAR = "RECTANGULAR"
    CIRCULAR = "CIRCULAR"


class EmbroideryHoop(Value):
    id: Identifier
    name: Text
    width_mm: Length
    height_mm: Length
    shape: HoopShape
    usable_boundary: PolygonGeometry | None = None
    manufacturer: Text | None = None
    model: Text | None = None

    @model_validator(mode="after")
    def diameter(self) -> Self:
        if self.shape == HoopShape.CIRCULAR and self.width_mm != self.height_mm:
            raise ValueError("circular hoop width_mm and height_mm must equal the diameter")
        return self


DesignGeometry = Annotated[
    Polyline | VectorPath | SatinColumn | PolygonGeometry, Field(discriminator="kind")
]


class EmbroideryObject(Value):
    id: Identifier
    name: Text
    source_geometry: DesignGeometry | None = None
    thread_id: Identifier
    parameters: StitchParameters
    visible: StrictBool = True
    locked: StrictBool = False
    entry: Point2D | None = None
    exit: Point2D | None = None
    metadata: Metadata | None = None

    @property
    def stitch_type(self) -> StitchType:
        return self.parameters.stitch_type

    @property
    def geometry(self) -> DesignGeometry | ManualStitchPath:
        if isinstance(self.parameters, ManualStitchParameters):
            return self.parameters.path
        assert self.source_geometry is not None  # established by compatible_geometry
        return self.source_geometry

    @model_validator(mode="after")
    def compatible_geometry(self) -> Self:
        required = {
            StitchType.RUNNING: (Polyline, VectorPath),
            StitchType.TRIPLE_RUNNING: (Polyline, VectorPath),
            StitchType.ZIGZAG: (Polyline, VectorPath),
            StitchType.SATIN: (SatinColumn,),
            StitchType.TATAMI_FILL: (PolygonGeometry,),
            StitchType.MANUAL: (type(None),),
        }[self.stitch_type]
        if not isinstance(self.source_geometry, required):
            expected = " or ".join(t.__name__ for t in required)
            if self.stitch_type == StitchType.MANUAL:
                expected = "no source_geometry (use parameters.path)"
            raise ValueError(f"object {self.id!r}: {self.stitch_type} requires {expected}")
        return self


class EmbroideryLayer(Value):
    id: Identifier
    name: Text
    objects: Ordered[EmbroideryObject] = ()
    visible: StrictBool = True
    locked: StrictBool = False

    @model_validator(mode="after")
    def identifiers(self) -> Self:
        unique_ids((obj.id for obj in self.objects), f"object in layer {self.id}")
        return self


class EmbroideryDesign(Value):
    id: Identifier
    name: Text
    layers: Ordered[EmbroideryLayer] = ()
    palette: ThreadPalette = Field(default_factory=ThreadPalette)
    hoop: EmbroideryHoop | None = None
    metadata: Metadata | None = None
    revision: Revision = 0

    @model_validator(mode="after")
    def references(self) -> Self:
        unique_ids((layer.id for layer in self.layers), "layer")
        unique_ids((obj.id for layer in self.layers for obj in layer.objects), "object")
        ids = self.palette.ids
        for layer in self.layers:
            for obj in layer.objects:
                if obj.thread_id not in ids:
                    raise ValueError(
                        f"object {obj.id!r} references unknown thread {obj.thread_id!r}"
                    )
        return self

    def revised(self, **changes: object) -> Self:
        """Return a validated successor while retaining the original design."""
        if "revision" in changes or "id" in changes:
            raise ValueError("a revision preserves id and increments revision automatically")
        return type(self).model_validate(
            {**vars(self), **changes, "revision": self.revision + 1}
        )
