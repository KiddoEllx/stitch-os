import platform
import sqlite3
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

from app.core.config import VERSION, Settings
from app.infrastructure.database import Database


class Health(BaseModel):
    status: Literal["ok"] = "ok"


class Version(BaseModel):
    version: str = VERSION


class Status(Version):
    environment: str
    system: str
    python: str
    sqlite: str
    database_connected: bool


def status_router(settings: Settings, database: Database) -> APIRouter:
    router = APIRouter(prefix="/api/v1")

    @router.get("/health")
    def health() -> Health:
        return Health()

    @router.get("/version")
    def version() -> Version:
        return Version()

    @router.get("/system/status")
    def status() -> Status:
        return Status(
            environment=settings.environment,
            system=f"{platform.system()} {platform.release()}",
            python=platform.python_version(),
            sqlite=sqlite3.sqlite_version,
            database_connected=database.connected(),
        )

    return router
