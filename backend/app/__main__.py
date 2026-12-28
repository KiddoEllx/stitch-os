"""Desktop process protocol. stdout is reserved for one private startup message."""

import asyncio
import json
import secrets
import socket
import sys
import threading

import uvicorn

from app.core.config import HOST, Settings
from app.core.logging import configure_logging
from app.main import create_app


async def serve() -> None:
    configure_logging()
    token = secrets.token_urlsafe(32)
    settings = Settings.from_environment(token)
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.bind((HOST, 0))
        port = listener.getsockname()[1]
        config = uvicorn.Config(
            create_app(settings),
            host=HOST,
            port=port,
            log_config=None,
            proxy_headers=False,
            access_log=False,
            ws="none",
            timeout_graceful_shutdown=2,
        )
        server = uvicorn.Server(config)

        def watch_parent() -> None:
            # EOF also arrives if the desktop process crashes.
            sys.stdin.buffer.read(1)
            server.should_exit = True

        threading.Thread(target=watch_parent, daemon=True).start()
        task = asyncio.create_task(server.serve(sockets=[listener]))
        while not server.started and not task.done():
            await asyncio.sleep(0.02)
        if server.started:
            print(json.dumps({"port": port, "token": token}), flush=True)
        await task


if __name__ == "__main__":
    asyncio.run(serve())
