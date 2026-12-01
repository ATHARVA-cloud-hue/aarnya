"""
Database access.

SQLite, reached through the stdlib driver. The schema is created and owned by
the pipeline (`pipeline/ingest.py`); the API reads the source-derived tables
and writes only the operator tables (reports, alerts, dispatch_log, audit),
which the pipeline preserves across re-runs.
"""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any

from .config import DB_PATH


class DatabaseUnavailable(RuntimeError):
    """The processed database has not been built yet."""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


@contextmanager
def connect(write: bool = False) -> Iterator[sqlite3.Connection]:
    """
    Open a connection with row access by name and foreign keys enforced.

    Commits on clean exit of a write transaction and rolls back on any
    exception, so a failed dispatch can never leave a half-written audit
    trail.
    """
    if not DB_PATH.exists():
        raise DatabaseUnavailable(
            f"{DB_PATH} does not exist. Run the pipeline first: "
            "python pipeline/ingest.py --validate"
        )
    conn = sqlite3.connect(DB_PATH, timeout=10.0)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA foreign_keys = ON")
        if write:
            conn.execute("PRAGMA journal_mode = WAL")
        yield conn
        if write:
            conn.commit()
    except Exception:
        if write:
            conn.rollback()
        raise
    finally:
        conn.close()


def rows_to_dicts(rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    return [dict(r) for r in rows]


def audit(
    conn: sqlite3.Connection,
    actor: str,
    action: str,
    subject: str | None = None,
    detail: str | None = None,
) -> None:
    """
    Append to the audit trail.

    Every state change an operator makes goes through here. The trail is
    append-only by convention: nothing in the API updates or deletes a row in
    `audit`.
    """
    conn.execute(
        "INSERT INTO audit (at, actor, action, subject, detail) "
        "VALUES (?,?,?,?,?)",
        (now_iso(), actor, action, subject, detail),
    )


def get_thresholds(conn: sqlite3.Connection) -> dict[str, float]:
    return {
        row["key"]: row["value"]
        for row in conn.execute("SELECT key, value FROM thresholds")
    }


def table_exists(conn: sqlite3.Connection, name: str) -> bool:
    row = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)
    ).fetchone()
    return row is not None
