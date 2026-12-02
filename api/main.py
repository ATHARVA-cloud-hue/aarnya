"""
Aarnya API.

Serves the register, composes and dispatches alerts, takes citizen reports,
and holds the audit trail. SQLite underneath, written by the pipeline and
extended by operators.

The alert path is deliberately two-step -- compose a draft, then confirm it --
because section 9 of the build brief requires a human to authorise every
message before it goes out, and section 13 forbids auto-send outright.
"""

from __future__ import annotations

import csv
import io
import json
import sqlite3
import sys
import uuid
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi import Body, FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from pipeline import reference as ref  # single source of truth for doctrine

from . import channels, config, operations
from .db import (
    DatabaseUnavailable,
    audit,
    connect,
    get_thresholds,
    now_iso,
    rows_to_dicts,
)
from .schemas import (
    AlertConfirmRequest,
    AlertDraftRequest,
    ThresholdUpdate,
)

app = FastAPI(
    title="Aarnya API",
    version="1.0.0",
    description=(
        "Ecological intelligence for the Maharashtra Forest Department. "
        "Register, alert dispatch, citizen reports and audit trail."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.exception_handler(DatabaseUnavailable)
async def _db_unavailable(_request: Any, exc: DatabaseUnavailable):
    """A missing database is an operator problem, not a 500."""
    return JSONResponse(
        status_code=503,
        content={
            "error": "database_unavailable",
            "detail": str(exc),
            "fix": "python pipeline/ingest.py --validate",
        },
    )


@app.exception_handler(channels.AutoSendRefused)
async def _auto_send_refused(_request: Any, exc: channels.AutoSendRefused):
    return JSONResponse(
        status_code=400,
        content={"error": "operator_confirmation_required", "detail": str(exc)},
    )


# ---------------------------------------------------------------------------
# Health and metadata
# ---------------------------------------------------------------------------


@app.get("/api/health")
def health() -> dict:
    try:
        with connect() as conn:
            cells = conn.execute("SELECT COUNT(*) c FROM cells").fetchone()["c"]
            run = conn.execute(
                "SELECT ran_at, validated FROM pipeline_runs "
                "ORDER BY id DESC LIMIT 1"
            ).fetchone()
        return {
            "status": "ok",
            "cells": cells,
            "last_pipeline_run": run["ran_at"] if run else None,
            "pipeline_validated": bool(run["validated"]) if run else None,
            "megadetector_enabled": config.MEGADETECTOR_ENABLED,
        }
    except DatabaseUnavailable as exc:
        return {"status": "no_database", "detail": str(exc)}


@app.get("/api/channels")
def list_channels() -> dict:
    """Which messaging providers are actually usable right now."""
    return {
        "channels": channels.channel_status(),
        "auto_send": False,
        "policy": (
            "A human operator must confirm before any message goes out. "
            "Aarnya never auto-sends."
        ),
    }


# ---------------------------------------------------------------------------
# Register
# ---------------------------------------------------------------------------

CELL_COLUMNS = (
    "cell_id, grid_ref, lon, lat, pop, people, forest, builtup, slope, "
    "ndvi_loss, ndvi_missing, interface, exposure, exposure_partial, "
    "exposure_rank, resistance, tier, tier_label, trigger_habitat, "
    "trigger_presence, trigger_reports, nearest_locality, "
    "nearest_locality_km, nearest_incident, nearest_incident_place, "
    "nearest_incident_km"
)

#: Columns an operator may sort by. An allow-list, because the value is
#: interpolated into SQL -- never accept a raw column name from a client.
SORTABLE = {
    "cell_id", "exposure", "exposure_rank", "ndvi_loss", "interface",
    "people", "pop", "forest", "builtup", "slope", "resistance", "tier",
    "nearest_locality",
}

BOOL_COLUMNS = {
    "ndvi_missing", "exposure_partial", "trigger_habitat",
    "trigger_presence", "trigger_reports",
}


def _cell_row(row: sqlite3.Row) -> dict[str, Any]:
    """
    Convert a row, restoring SQLite's integers to booleans.

    Tri-state triggers stay tri-state: NULL means "no data for this trigger",
    which is not the same as False and must never collapse into it.
    """
    out = dict(row)
    for key in BOOL_COLUMNS:
        if key in out and out[key] is not None:
            out[key] = bool(out[key])
    return out


def query_cells(
    tier: str | None = None,
    search: str | None = None,
    trigger_habitat: bool | None = None,
    sort: str = "exposure",
    order: str = "desc",
    limit: int = 1000,
    offset: int = 0,
) -> dict:
    """
    The register query, as a plain function.

    Kept separate from the route so the CSV export can reuse it. Calling a
    FastAPI route function directly would pass its `Query(...)` defaults
    through as objects rather than values, which is a quiet way to produce a
    500.
    """
    if sort not in SORTABLE:
        raise HTTPException(
            status_code=400,
            detail=f"cannot sort by {sort!r}; allowed: {sorted(SORTABLE)}",
        )
    direction = "DESC" if order.lower() == "desc" else "ASC"

    where: list[str] = []
    params: list[Any] = []

    if tier:
        tiers = [t.strip() for t in tier.split(",") if t.strip()]
        valid = [t for t in tiers if t in ("green", "yellow", "orange", "red")]
        if valid:
            where.append(f"tier IN ({','.join('?' * len(valid))})")
            params.extend(valid)
    if search:
        where.append("(cell_id LIKE ? OR nearest_locality LIKE ? OR grid_ref LIKE ?)")
        token = f"%{search.strip()}%"
        params.extend([token, token, token])
    if trigger_habitat is not None:
        where.append("trigger_habitat IS ?" if trigger_habitat else
                     "(trigger_habitat = 0 OR trigger_habitat IS NULL)")
        if trigger_habitat:
            params.append(1)

    clause = f"WHERE {' AND '.join(where)}" if where else ""

    with connect() as conn:
        total = conn.execute(
            f"SELECT COUNT(*) c FROM cells {clause}", params
        ).fetchone()["c"]
        rows = conn.execute(
            f"SELECT {CELL_COLUMNS} FROM cells {clause} "
            # NULLs last on a descending sort, so unscored cells never head
            # a ranked list.
            f"ORDER BY ({sort} IS NULL), {sort} {direction}, cell_id ASC "
            f"LIMIT ? OFFSET ?",
            [*params, limit, offset],
        ).fetchall()

    return {
        "total": total,
        "count": len(rows),
        "offset": offset,
        "cells": [_cell_row(r) for r in rows],
    }


@app.get("/api/cells")
def list_cells(
    tier: str | None = Query(default=None, description="comma-separated tier filter"),
    search: str | None = Query(default=None, max_length=120),
    trigger_habitat: bool | None = Query(default=None),
    sort: str = Query(default="exposure"),
    order: str = Query(default="desc", pattern="^(asc|desc|ASC|DESC)$"),
    limit: int = Query(default=1000, ge=1, le=2000),
    offset: int = Query(default=0, ge=0),
) -> dict:
    """Thin HTTP wrapper. All the work is in `query_cells`."""
    return query_cells(
        tier=tier,
        search=search,
        trigger_habitat=trigger_habitat,
        sort=sort,
        order=order,
        limit=limit,
        offset=offset,
    )


@app.get("/api/cells/{cell_id}")
def get_cell(cell_id: str) -> dict:
    with connect() as conn:
        row = conn.execute(
            f"SELECT {CELL_COLUMNS}, geometry FROM cells WHERE cell_id = ?",
            (cell_id,),
        ).fetchone()
        if row is None:
            raise HTTPException(404, f"no cell {cell_id!r}")
        cell = _cell_row(row)
        cell["geometry"] = json.loads(row["geometry"])

        reports = conn.execute(
            "SELECT public_id, created_at, kind, status FROM reports "
            "WHERE cell_id = ? ORDER BY created_at DESC LIMIT 20",
            (cell_id,),
        ).fetchall()
        alerts = conn.execute(
            "SELECT public_id, created_at, tier, status FROM alerts "
            "WHERE cell_id = ? ORDER BY created_at DESC LIMIT 20",
            (cell_id,),
        ).fetchall()

    cell["reports"] = rows_to_dicts(reports)
    cell["alerts"] = rows_to_dicts(alerts)
    # Only volunteer-verified reports may ever count toward a trigger.
    cell["verified_report_count"] = sum(
        1 for r in cell["reports"] if r["status"] == "verified"
    )
    return cell


@app.get("/api/cells.csv")
def export_cells_csv(
    tier: str | None = None,
    search: str | None = None,
) -> Response:
    """
    Server-generated CSV of the register.

    Nulls are written as an empty field, never as 0: a reader opening this in
    a spreadsheet must be able to tell "not measured" from "measured as zero".
    """
    payload = query_cells(
        tier=tier, search=search, sort="exposure", order="desc", limit=2000
    )
    columns = [
        "cell_id", "grid_ref", "lat", "lon", "tier", "tier_label",
        "exposure", "exposure_rank", "exposure_partial", "interface",
        "ndvi_loss", "ndvi_missing", "people", "pop", "forest", "builtup",
        "slope", "resistance", "trigger_habitat", "trigger_presence",
        "trigger_reports", "nearest_locality", "nearest_locality_km",
        "nearest_incident_place", "nearest_incident_km",
    ]

    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(columns)
    for cell in payload["cells"]:
        writer.writerow(
            ["" if cell.get(c) is None else cell.get(c) for c in columns]
        )

    body = buffer.getvalue()
    stamp = now_iso().replace(":", "").replace("-", "")
    return Response(
        content=body,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": (
                f'attachment; filename="netra_register_{stamp}.csv"'
            )
        },
    )


# ---------------------------------------------------------------------------
# Thresholds
# ---------------------------------------------------------------------------


@app.get("/api/thresholds")
def read_thresholds() -> dict:
    with connect() as conn:
        rows = conn.execute(
            "SELECT key, value, label, updated_at, updated_by FROM thresholds "
            "ORDER BY key"
        ).fetchall()
    return {"thresholds": rows_to_dicts(rows)}


@app.put("/api/thresholds")
def update_thresholds(body: ThresholdUpdate) -> dict:
    """
    Tune thresholds at runtime (/admin).

    Tuned values are stored in the `thresholds` table, which is operator state
    the pipeline preserves. The shipped BASELINES in the pipeline are a
    separate, immutable reference, so tuning can never invalidate the
    section 0c validation.
    """
    with connect(write=True) as conn:
        known = set(get_thresholds(conn))
        unknown = set(body.values) - known
        if unknown:
            raise HTTPException(
                400, f"unknown threshold(s): {sorted(unknown)}"
            )
        for key, value in body.values.items():
            conn.execute(
                "UPDATE thresholds SET value = ?, updated_at = ?, "
                "updated_by = ? WHERE key = ?",
                (value, now_iso(), body.operator, key),
            )
        audit(
            conn,
            body.operator,
            "thresholds.update",
            ",".join(sorted(body.values)),
            json.dumps(body.values),
        )
        rows = conn.execute(
            "SELECT key, value, label, updated_at, updated_by FROM thresholds "
            "ORDER BY key"
        ).fetchall()
    return {"thresholds": rows_to_dicts(rows)}


# ---------------------------------------------------------------------------
# Recipients
# ---------------------------------------------------------------------------


@app.get("/api/recipients")
def list_recipients(tier: str | None = None) -> dict:
    sql = "SELECT id, tier, name, channel, target, enabled FROM recipient_groups"
    params: list[Any] = []
    if tier:
        sql += " WHERE tier = ?"
        params.append(tier)
    sql += " ORDER BY tier, name"
    with connect() as conn:
        rows = conn.execute(sql, params).fetchall()
    groups = rows_to_dicts(rows)
    for g in groups:
        g["enabled"] = bool(g["enabled"])
    return {"groups": groups}


# ---------------------------------------------------------------------------
# Alerts
# ---------------------------------------------------------------------------


def _render_template(tier: str, cell_id: str | None, locality: str | None) -> str:
    """Fill a section 9 template. The wording itself is never altered here."""
    template = ref.MESSAGE_TEMPLATES.get(tier, "")
    return template.format(
        locality=locality or "the area",
        id=cell_id or "unassigned",
    )


@app.get("/api/alerts/template")
def alert_template(
    tier: str,
    cell_id: str | None = None,
    locality: str | None = None,
) -> dict:
    if tier not in ref.MESSAGE_TEMPLATES:
        raise HTTPException(400, f"unknown tier {tier!r}")

    resolved = locality
    if cell_id and not resolved:
        with connect() as conn:
            row = conn.execute(
                "SELECT nearest_locality FROM cells WHERE cell_id = ?",
                (cell_id,),
            ).fetchone()
            if row:
                resolved = row["nearest_locality"]

    message = _render_template(tier, cell_id, resolved)
    doctrine = next(
        (d for d in ref.TIER_DOCTRINE if d["tier"] == tier), None
    )
    return {
        "tier": tier,
        "cell_id": cell_id,
        "locality": resolved,
        "message": message,
        "sends_message": bool(doctrine and doctrine["sends_message"]),
        "doctrine": doctrine,
    }


@app.post("/api/alerts", status_code=201)
def create_alert(body: AlertDraftRequest) -> dict:
    """
    Compose a draft. This never sends anything -- it only records intent.
    """
    if body.tier not in ref.MESSAGE_TEMPLATES:
        raise HTTPException(400, f"unknown tier {body.tier!r}")

    locality = body.locality
    with connect(write=True) as conn:
        if body.cell_id:
            row = conn.execute(
                "SELECT nearest_locality FROM cells WHERE cell_id = ?",
                (body.cell_id,),
            ).fetchone()
            if row is None:
                raise HTTPException(404, f"no cell {body.cell_id!r}")
            locality = locality or row["nearest_locality"]

        message = body.message or _render_template(
            body.tier, body.cell_id, locality
        )
        public_id = f"ALT-{uuid.uuid4().hex[:10].upper()}"
        cursor = conn.execute(
            "INSERT INTO alerts (public_id, created_at, tier, cell_id, "
            "locality, message, status, operator) "
            "VALUES (?,?,?,?,?,?,'draft',?)",
            (
                public_id,
                now_iso(),
                body.tier,
                body.cell_id,
                locality,
                message,
                body.operator,
            ),
        )
        audit(
            conn,
            body.operator or "unknown",
            "alert.draft",
            public_id,
            f"tier={body.tier} cell={body.cell_id}",
        )
        row = conn.execute(
            "SELECT * FROM alerts WHERE id = ?", (cursor.lastrowid,)
        ).fetchone()
    return dict(row)


@app.get("/api/alerts")
def list_alerts(limit: int = Query(default=100, ge=1, le=500)) -> dict:
    with connect() as conn:
        rows = conn.execute(
            "SELECT * FROM alerts ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
    return {"alerts": rows_to_dicts(rows)}


@app.post("/api/alerts/{public_id}/confirm")
def confirm_alert(public_id: str, body: AlertConfirmRequest) -> dict:
    """
    Operator confirmation. This is the only path that can send a message.

    The dispatch result is written to the audit trail exactly as the provider
    reported it: a deep link records `prepared`, not `sent`, because at that
    point nothing has been delivered.
    """
    with connect(write=True) as conn:
        alert = conn.execute(
            "SELECT * FROM alerts WHERE public_id = ?", (public_id,)
        ).fetchone()
        if alert is None:
            raise HTTPException(404, f"no alert {public_id!r}")
        if alert["status"] != "draft":
            raise HTTPException(
                409,
                f"alert {public_id} is already {alert['status']}; "
                "a dispatched alert cannot be re-sent",
            )

        recipients = body.recipients
        if not recipients:
            rows = conn.execute(
                "SELECT name FROM recipient_groups "
                "WHERE tier = ? AND enabled = 1 ORDER BY name",
                (alert["tier"],),
            ).fetchall()
            recipients = [r["name"] for r in rows]

        result = channels.dispatch(
            message=alert["message"],
            recipients=recipients,
            tier=alert["tier"],
            confirmed_by=body.operator,
            preferred=body.provider,
        )

        stamp = now_iso()
        conn.execute(
            "UPDATE alerts SET status = ?, operator = ?, confirmed_at = ?, "
            "reason = ? WHERE id = ?",
            (result.status, body.operator, stamp, body.reason, alert["id"]),
        )
        conn.execute(
            "INSERT INTO dispatch_log (alert_id, dispatched_at, tier, "
            "cell_id, locality, channel, provider, recipients, operator, "
            "status, detail, message) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                alert["id"],
                stamp,
                alert["tier"],
                alert["cell_id"],
                alert["locality"],
                result.channel,
                result.provider,
                json.dumps(result.recipients),
                body.operator,
                result.status,
                result.detail,
                alert["message"],
            ),
        )
        audit(
            conn,
            body.operator,
            "alert.dispatch",
            public_id,
            f"tier={alert['tier']} provider={result.provider} "
            f"status={result.status}",
        )
        updated = conn.execute(
            "SELECT * FROM alerts WHERE id = ?", (alert["id"],)
        ).fetchone()

    return {
        "alert": dict(updated),
        "dispatch": {
            "channel": result.channel,
            "provider": result.provider,
            "status": result.status,
            "detail": result.detail,
            "recipients": result.recipients,
            "link": result.link,
        },
    }


@app.delete("/api/alerts/{public_id}")
def discard_alert(
    public_id: str, operator: str = Body(embed=True, default="unknown")
) -> dict:
    """Discard an unsent draft. A dispatched alert is never deleted."""
    with connect(write=True) as conn:
        alert = conn.execute(
            "SELECT * FROM alerts WHERE public_id = ?", (public_id,)
        ).fetchone()
        if alert is None:
            raise HTTPException(404, f"no alert {public_id!r}")
        if alert["status"] != "draft":
            raise HTTPException(
                409,
                "only an unsent draft can be discarded; the dispatch log is "
                "an audit trail and is append-only",
            )
        conn.execute("DELETE FROM alerts WHERE id = ?", (alert["id"],))
        audit(conn, operator, "alert.discard", public_id, None)
    return {"discarded": public_id}


@app.get("/api/dispatch")
def dispatch_log(limit: int = Query(default=200, ge=1, le=1000)) -> dict:
    with connect() as conn:
        rows = conn.execute(
            "SELECT * FROM dispatch_log ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
    entries = rows_to_dicts(rows)
    for e in entries:
        try:
            e["recipients"] = json.loads(e["recipients"])
        except (TypeError, ValueError):
            e["recipients"] = []
    return {"dispatches": entries}


@app.get("/api/audit")
def audit_log(limit: int = Query(default=200, ge=1, le=1000)) -> dict:
    with connect() as conn:
        rows = conn.execute(
            "SELECT * FROM audit ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
    return {"entries": rows_to_dicts(rows)}


@app.get("/api/incidents")
def list_incidents() -> dict:
    with connect() as conn:
        rows = conn.execute(
            "SELECT * FROM incidents ORDER BY date"
        ).fetchall()
    entries = rows_to_dicts(rows)
    for e in entries:
        e["in_grid"] = bool(e["in_grid"])
    return {
        "incidents": entries,
        "grid_extent": {
            "buffer_km": ref.GRID_BUFFER_KM,
            "documented_movement_km": ref.DOCUMENTED_MOVEMENT_KM,
            "limitation": ref.GRID_EXTENT_LIMITATION,
            "detail": ref.GRID_EXTENT_DETAIL,
        },
    }


@app.get("/api/layers")
def list_layers() -> dict:
    with connect() as conn:
        rows = conn.execute("SELECT * FROM layers ORDER BY status, key").fetchall()
    return {"layers": rows_to_dicts(rows)}


# ---------------------------------------------------------------------------
# The write path -- citizen reports, camera frames, recipient groups, tier
# recomputation -- lives in `operations.py`, so the system's whole mutable
# surface is readable in one file. Included last so every route in this
# module is already registered.
# ---------------------------------------------------------------------------

app.include_router(operations.router)
