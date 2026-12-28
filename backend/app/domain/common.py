"""Shared scalar contracts for machine-independent project data."""

from collections.abc import Iterable, Mapping
from types import MappingProxyType
from typing import Annotated, TypeVar

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    PlainSerializer,
    StrictBool,
    StrictFloat,
    StrictInt,
    StrictStr,
    StringConstraints,
)

Number = Annotated[StrictFloat, Field(allow_inf_nan=False)]
Length = Annotated[Number, Field(gt=0)]
Count = Annotated[StrictInt, Field(ge=0)]
Revision = Count
SchemaVersion = Annotated[StrictInt, Field(ge=1, le=1)]
Text = Annotated[StrictStr, StringConstraints(pattern=r"\S")]
Identifier = Annotated[Text, StringConstraints(pattern=r"^\S+$")]
MetadataValue = StrictStr | StrictInt | Number | StrictBool | None
Metadata = Annotated[
    Mapping[Text, MetadataValue],
    AfterValidator(MappingProxyType),
    PlainSerializer(dict, return_type=dict[str, MetadataValue]),
]


class Value(BaseModel):
    model_config = ConfigDict(
        frozen=True,
        extra="forbid",
        allow_inf_nan=False,
        validate_default=True,
        revalidate_instances="always",
    )


T = TypeVar("T")


def _ordered(value: object) -> object:
    if not isinstance(value, (list, tuple)):
        raise ValueError("unordered or invalid input, supply a list or tuple")
    return value


Ordered = Annotated[tuple[T, ...], BeforeValidator(_ordered)]


def unique_ids(items: Iterable[str], scope: str) -> None:
    seen: set[str] = set()
    for index, identifier in enumerate(items):
        if identifier in seen:
            raise ValueError(f"duplicate {scope} id {identifier!r} at position {index}")
        seen.add(identifier)
