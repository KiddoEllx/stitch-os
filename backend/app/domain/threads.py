import re
from typing import Annotated, Self

from pydantic import Field, StrictInt, model_validator

from .common import Identifier, Metadata, Ordered, Text, Value, unique_ids

Channel = Annotated[StrictInt, Field(ge=0, le=255)]


class ThreadColor(Value):
    red: Channel
    green: Channel
    blue: Channel

    @property
    def hex(self) -> str:
        return f"#{self.red:02X}{self.green:02X}{self.blue:02X}"

    @classmethod
    def from_hex(cls, value: str) -> Self:
        if not re.fullmatch(r"#[0-9A-Fa-f]{6}", value):
            raise ValueError("expected #RRGGBB")
        return cls(red=int(value[1:3], 16), green=int(value[3:5], 16), blue=int(value[5:], 16))


class EmbroideryThread(Value):
    id: Identifier
    name: Text
    color: ThreadColor
    manufacturer: Text | None = None
    catalog_number: Text | None = None
    material: Text | None = None
    weight: Text | None = None
    metadata: Metadata | None = None


class ThreadPalette(Value):
    threads: Ordered[EmbroideryThread] = ()

    @model_validator(mode="after")
    def references(self) -> Self:
        unique_ids((thread.id for thread in self.threads), "thread")
        return self

    @property
    def ids(self) -> frozenset[str]:
        return frozenset(thread.id for thread in self.threads)
