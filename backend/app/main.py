import json
import logging
import secrets
import sqlite3
from asyncio import Lock
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import asdict
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from app.api.status import status_router
from app.core.config import VERSION, Settings

# Load native geometry dependencies before the Windows parent watcher blocks on stdin.
from app.engines.dst import encode
from app.infrastructure.database import Database
from app.preview import MAX_BYTES, Preview, example, open_project

log = logging.getLogger(__name__)


def create_app(settings: Settings) -> FastAPI:
    database = Database(settings.database)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        try:
            database.initialize()
        except (OSError, sqlite3.Error):
            log.exception("Database initialization failed")
        log.info("Backend ready")
        try:
            yield
        finally:
            log.info("Backend stopped")

    async def authenticate(request: Request) -> None:
        expected = f"Bearer {settings.token.get_secret_value()}"
        supplied = request.headers.get("authorization", "")
        if not secrets.compare_digest(supplied.encode(), expected.encode()):
            raise HTTPException(401, "Unauthorized", headers={"WWW-Authenticate": "Bearer"})

    app = FastAPI(
        title="STITCH OS",
        version=VERSION,
        lifespan=lifespan,
        openapi_url=None,
        dependencies=[Depends(authenticate)],
    )

    @app.exception_handler(Exception)
    async def unexpected_error(_: Request, exc: Exception) -> JSONResponse:
        log.error("Unhandled API error", exc_info=exc)
        return JSONResponse({"detail": "Internal server error"}, status_code=500)

    app.include_router(status_router(settings, database))

    # A superseded file can still be validating when another load starts.
    preview_lock = Lock()

    @app.post("/api/v1/preview/{kind}")
    async def stitch_preview(
        kind: Literal["project", "motif", "hole", "dst", "dst-strict"], request: Request
    ) -> Response:
        exporting = kind in ("dst", "dst-strict")
        limit = 16 * 1024 * 1024 if exporting else MAX_BYTES
        data = bytearray()
        async for chunk in request.stream():
            if len(data) + len(chunk) > limit:
                if exporting:
                    return Response("Preview exceeds 16 MiB.", 413)
                return Response("Choose a project JSON up to 12 MiB.", 413)
            data.extend(chunk)

        def build() -> Response:
            try:
                if exporting:
                    result = encode(
                        Preview.model_validate_json(data), reject_trims=kind == "dst-strict"
                    )
                    line = json.dumps(
                        {"report": asdict(result.report), "sheet": result.sheet},
                        ensure_ascii=False,
                    )
                    return Response(
                        line.encode() + b"\n" + result.data,
                        media_type="application/octet-stream",
                    )
                view = open_project(bytes(data)) if kind == "project" else example(kind)
            except ValidationError:
                return Response("Invalid export data. Reopen a valid schema 1 project.", 422)
            except ValueError as exc:
                return Response(str(exc), 422)
            return Response(
                view.model_dump_json(exclude_none=True), media_type="application/json"
            )

        async with preview_lock:
            return await run_in_threadpool(build)

    return app
