"""Project aggregate. A plan can be absent or stale without losing the editable design."""

import re
from datetime import datetime
from typing import Self

from pydantic import AwareDatetime, field_validator, model_validator

from .common import Identifier, Metadata, SchemaVersion, Text, Value
from .design import EmbroideryDesign
from .plan import StitchPlan


class EmbroideryProject(Value):
    schema_version: SchemaVersion
    id: Identifier
    name: Text
    created_at: AwareDatetime
    updated_at: AwareDatetime
    design: EmbroideryDesign
    stitch_plan: StitchPlan | None = None
    metadata: Metadata | None = None

    @field_validator("created_at", "updated_at", mode="before")
    @classmethod
    def explicit_timestamp(cls, value: object) -> datetime | str:
        if isinstance(value, datetime):
            return value
        if isinstance(value, str) and re.fullmatch(
            r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)", value
        ):
            return value
        raise ValueError("expected ISO timestamp with offset and at most six fractional digits")

    @model_validator(mode="after")
    def consistency(self) -> Self:
        if self.updated_at < self.created_at:
            raise ValueError("updated_at precedes created_at")
        plan = self.stitch_plan
        if plan is not None:
            if plan.source_design_id != self.design.id:
                raise ValueError(f"plan {plan.id!r} belongs to another design")
            if plan.source_revision > self.design.revision:
                raise ValueError(f"plan {plan.id!r} references a future design revision")
            plan.validate_threads(self.design.palette)
        return self
