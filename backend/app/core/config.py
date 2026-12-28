import os
import tomllib
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, SecretStr

ROOT = Path(__file__).resolve().parents[2]
VERSION: str = tomllib.loads((ROOT / "pyproject.toml").read_text("utf-8"))["project"]["version"]
HOST = "127.0.0.1"


class Settings(BaseModel):
    model_config = ConfigDict(frozen=True)
    token: SecretStr
    database: Path
    environment: Literal["development", "test", "production"] = "development"

    @classmethod
    def from_environment(cls, token: str) -> "Settings":
        data = Path(os.environ.get("LOCALAPPDATA", Path.home() / ".local/share"))
        return cls.model_validate(
            {
                "token": token,
                "database": os.environ.get(
                    "STITCH_DATABASE", data / "StitchOS" / "runtime.sqlite3"
                ),
                "environment": os.environ.get("STITCH_ENV", "development"),
            }
        )
