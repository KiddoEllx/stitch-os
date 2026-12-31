import json
import logging
import secrets
import sqlite3
from asyncio import Lock
from collections import deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import asdict
from hashlib import sha256
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from app.api.status import status_router
from app.core.config import VERSION, Settings

# Load native geometry dependencies before the Windows parent watcher blocks on stdin.
from app.engines.dst import encode
from app.engines.plan_review import EditSource
from app.infrastructure.database import Database
from app.layers import LayerEdit
from app.preview import MAX_BYTES, Preview, ProfileEdit, example, open_project, regenerate
from app.properties import PropertyEdit
from app.threads import ThreadEdit
from app.transforms import PathEdit, Transform
from app.workspace import MAX_WORKSPACE, open_workspace, serialize_workspace, workspace_size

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
    # An abandoned load can finish after the active preview. Retain only digests
    # of recent server-generated snapshots, never image data or supplied plans.
    generated: deque[bytes] = deque(maxlen=51)

    @app.post("/api/v1/preview/{kind}")
    async def stitch_preview(
        kind: Literal[
            "project",
            "workspace",
            "serialize",
            "workspace-size",
            "motif",
            "hole",
            "line",
            "transform",
            "path",
            "layers",
            "properties",
            "threads",
            "profile",
            "restore",
            "dst",
            "dst-strict",
        ],
        request: Request,
    ) -> Response:
        exporting = kind in ("dst", "dst-strict")
        large = exporting or kind in ("restore", "workspace", "serialize", "workspace-size")
        limit = 16 * 1024 * 1024 if large else MAX_BYTES
        data = bytearray()
        async for chunk in request.stream():
            if len(data) + len(chunk) > limit:
                if large:
                    return Response("Preview exceeds 16 MiB.", 413)
                return Response("Choose a project JSON up to 12 MiB.", 413)
            data.extend(chunk)

        def build() -> Response:
            try:
                if kind == "workspace-size":
                    return JSONResponse(workspace_size(bytes(data)))
                if kind == "serialize":
                    return Response(
                        serialize_workspace(bytes(data), generated=generated),
                        media_type="application/json",
                    )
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
                edits = {
                    "transform": Transform,
                    "path": PathEdit,
                    "layers": LayerEdit,
                    "properties": PropertyEdit,
                    "threads": ThreadEdit,
                    "profile": ProfileEdit,
                    "restore": EditSource,
                }
                if kind == "workspace":
                    view = open_workspace(bytes(data))
                elif kind in edits:
                    model = edits[kind]
                    view = regenerate(model.model_validate_json(data))
                    if view is None:
                        return Response(b"", media_type="application/octet-stream")
                else:
                    view = open_project(bytes(data)) if kind == "project" else example(kind)
            except ValidationError:
                if kind in ("workspace", "serialize", "workspace-size"):
                    return Response("Invalid editable workspace.", 422)
                if kind == "restore":
                    return Response("Invalid workspace history source.", 422)
                if kind == "profile":
                    return Response("Invalid lock stitch setting.", 422)
                if kind == "threads":
                    return Response("Check the thread name, RGB channels and selection.", 422)
                if kind == "properties":
                    return Response(
                        "Invalid stitch settings. Check lengths, angle and split limits.",
                        422,
                    )
                if kind == "layers":
                    return Response("Invalid layer edit. Check names and selection.", 422)
                if kind == "path":
                    return Response(
                        "Invalid path. Check endpoints, thread and stitch length.", 422
                    )
                if kind == "transform":
                    return Response(
                        "Invalid transform. Check dimensions and coordinates.",
                        422,
                    )
                return Response("Invalid export data. Reopen a valid schema 1 project.", 422)
            except ArithmeticError:
                return Response("Coordinates exceed the supported precision.", 422)
            except ValueError as exc:
                return Response(str(exc), 422)
            body = view.model_dump_json(exclude_none=True).encode()
            if len(body) > 16 * 1024 * 1024:
                if kind in edits or kind == "workspace":
                    return Response("Regenerated preview exceeds 16 MiB.", 413)
                # Preserve the existing transport budget for stitch-only review.
                body = view.model_dump_json(
                    exclude_none=True, exclude={"outlines", "review_layers"}
                ).encode()
            if kind != "project" and len(body) <= MAX_WORKSPACE:
                generated.append(sha256(body).digest())
            return Response(body, media_type="application/json")

        async with preview_lock:
            return await run_in_threadpool(build)

    return app
