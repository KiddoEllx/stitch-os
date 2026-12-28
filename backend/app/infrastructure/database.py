import logging
import sqlite3
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class Database:
    path: Path

    def initialize(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(self.path, timeout=1)) as conn, conn:
            conn.execute(
                "CREATE TABLE IF NOT EXISTS runtime_metadata "
                "(key TEXT PRIMARY KEY, value TEXT NOT NULL)"
            )

    def connected(self) -> bool:
        # Opening read-only prevents a missing database from being silently recreated.
        try:
            uri = self.path.resolve().as_uri() + "?mode=ro"
            with closing(sqlite3.connect(uri, uri=True, timeout=1)) as conn:
                conn.execute("SELECT key FROM runtime_metadata LIMIT 1").fetchone()
            return True
        except (sqlite3.Error, OSError):
            log.exception("Database probe failed")
            return False
