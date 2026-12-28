import json
import os
import platform
import secrets
import sqlite3
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx
from fastapi.testclient import TestClient

from app.core.config import ROOT, VERSION, Settings
from app.main import create_app


def test_api_and_database_loss(tmp_path: Path) -> None:
    token = secrets.token_urlsafe()
    db = tmp_path / "test #1.sqlite3"
    app = create_app(Settings.from_environment(token).model_copy(update={"database": db}))
    with TestClient(app, raise_server_exceptions=False) as client:
        for path in ("health", "version", "system/status"):
            assert client.get(f"/api/v1/{path}").status_code == 401
        url = "/api/v1/system/status"
        headers = {"Origin": "https://example.org", "Authorization": "Bearer wrong"}
        assert client.get(url, headers=headers).status_code == 401
        assert "access-control-allow-origin" not in client.options(url, headers=headers).headers
        client.headers.update({"Authorization": f"Bearer {token}"})
        assert client.get("/api/v1/health").json() == {"status": "ok"}
        assert client.get("/api/v1/version").json() == {"version": VERSION}
        assert client.get("/docs").status_code == 404
        status = client.get(url).json()
        assert status["database_connected"] is True
        assert status["python"] == platform.python_version()
        assert status["sqlite"] == sqlite3.sqlite_version
        assert token not in str(status)
        db.unlink()
        assert client.get(url).json()["database_connected"] is False
        assert not db.exists()


def test_failed_database_startup(tmp_path: Path) -> None:
    token = secrets.token_urlsafe()
    settings = Settings.from_environment(token).model_copy(update={"database": tmp_path})
    with TestClient(create_app(settings)) as client:
        client.headers.update({"Authorization": f"Bearer {token}"})
        assert client.get("/api/v1/system/status").json()["database_connected"] is False
        assert client.get("/api/v1/health").status_code == 200


def test_version_alignment() -> None:
    frontend = ROOT.parent / "frontend"
    assert json.loads((frontend / "package.json").read_text())["version"] == VERSION
    import tomllib

    with (frontend / "src-tauri/Cargo.toml").open("rb") as manifest:
        assert tomllib.load(manifest)["package"]["version"] == VERSION


def test_two_real_servers_and_parent_exit(tmp_path: Path) -> None:
    processes: list[subprocess.Popen[str]] = []
    ports: set[int] = set()
    with ThreadPoolExecutor(max_workers=2) as pool, httpx.Client(trust_env=False) as client:
        try:
            for index in range(2):
                db = tmp_path / f"{index}.sqlite3"
                process = subprocess.Popen(
                    [sys.executable, "-m", "app"],
                    cwd=ROOT,
                    env=dict(os.environ, STITCH_DATABASE=str(db), STITCH_ENV="test"),
                    stdin=subprocess.PIPE,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=True,
                )
                processes.append(process)
                assert process.stdout is not None
                line = pool.submit(process.stdout.readline).result(timeout=30)
                if not line:
                    raise AssertionError(process.communicate(timeout=5)[1])
                handshake = json.loads(line)
                port = handshake["port"]
                assert port not in ports
                ports.add(port)
                base = f"http://127.0.0.1:{port}/api/v1"
                headers = {"Authorization": "Bearer " + handshake["token"]}
                assert client.get(base + "/health").status_code == 401
                assert client.get(base + "/health", headers=headers).json() == {"status": "ok"}
                status = client.get(base + "/system/status", headers=headers).json()
                assert status["environment"] == "test"
                assert status["database_connected"] is True
                assert db.is_file()
            for process in processes:
                _, logs = process.communicate(timeout=10)
                assert process.returncode == 0, logs
                assert "Backend stopped" in logs
                assert handshake["token"] not in logs
        finally:
            for process in processes:
                if process.poll() is None:
                    process.kill()
                    process.wait()
