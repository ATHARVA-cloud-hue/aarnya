"""
Operational write-path routes: citizen reports, camera frames, recipient
groups, tier recomputation and pipeline status.

Kept out of `main.py` because these are the endpoints that CHANGE things.
Grouping them makes the system's whole mutable surface readable in one file:
five tables, one upload directory, and an audit row for every write.
"""

from __future__ import annotations

import json
import math
import sqlite3
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile

from pipeline import derive, ingest
from pipeline import reference as ref

from . import config, detector
from .db import (
    DatabaseUnavailable,
    audit,
    connect,
    get_thresholds,
    now_iso,
    rows_to_dicts,
)
from .schemas import RecipientUpsert, RecomputeRequest, ReportVerdict

router = APIRouter()

REPORT_KINDS = ("sighting", "pugmark", "livestock_kill", "pet_kill", "scat")

#: Accepted upload types, mapped to the suffix we store them under. The
#: client's own filename is never reused: it is attacker-controlled input.
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
MAX_IMAGE_BYTES = 8 * 1024 * 1024

#: Half a cell diagonal. A point further than this from every centroid is
#: outside the grid, and is recorded as such rather than snapped to the
#: nearest edge cell -- the grid has a documented 2 km buffer and a report
#: from beyond it genuinely has no cell.
CELL_SNAP_KM = 0.75


# ---------------------------------------------------------------------------
# Citizen reports
#
# The asymmetry rule is enforced here, not in the UI: only a report a
# volunteer has VERIFIED may ever count toward a trigger. An unverified report
# is visible and counted separately but contributes nothing. A rejection is
# recorded too -- a false alarm is data about the channel's reliability.
# ---------------------------------------------------------------------------


def _report_row(row: sqlite3.Row) -> dict:
    out = dict(row)
    # Expose only the filename: the upload directory layout is not part of
    # the public contract.
    out["photo"] = Path(out["photo_path"]).name if out.get("photo_path") else None
    out.pop("photo_path", None)
    return out


def _cell_containing(
    conn: sqlite3.Connection, lat: float, lon: float
) -> str | None:
    row = conn.execute(
        "SELECT cell_id, lat, lon FROM cells "
        "ORDER BY (lat - ?) * (lat - ?) + (lon - ?) * (lon - ?) ASC LIMIT 1",
        (lat, lat, lon, lon),
    ).fetchone()
    if row is None:
        return None
    dlat = (row["lat"] - lat) * 111.0
    dlon = (row["lon"] - lon) * 111.0 * math.cos(math.radians(lat))
    return row["cell_id"] if math.hypot(dlat, dlon) <= CELL_SNAP_KM else None


async def _store_upload(
    upload: UploadFile, directory: Path, prefix: str
) -> tuple[Path, int]:
    suffix = ALLOWED_IMAGE_TYPES.get(upload.content_type or "")
    if suffix is None:
        raise HTTPException(
            415,
            f"type {upload.content_type!r} not accepted; use "
            f"{', '.join(sorted(ALLOWED_IMAGE_TYPES))}",
        )
    payload = await upload.read()
    if not payload:
        raise HTTPException(400, "uploaded file is empty")
    if len(payload) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "uploaded file exceeds 8 MB")
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / f"{prefix}-{uuid.uuid4().hex}{suffix}"
    path.write_bytes(payload)
    return path, len(payload)


@router.get("/api/reports")
def list_reports(
    status: str | None = Query(default=None),
    limit: int = Query(default=500, ge=1, le=2000),
) -> dict:
    sql = "SELECT * FROM reports"
    params: list[Any] = []
    if status:
        if status not in ("unverified", "verified", "rejected"):
            raise HTTPException(400, f"unknown status {status!r}")
        sql += " WHERE status = ?"
        params.append(status)
    sql += " ORDER BY created_at DESC LIMIT ?"
    params.append(limit)

    with connect() as conn:
        rows = conn.execute(sql, params).fetchall()
        counts = {
            r["status"]: r["n"]
            for r in conn.execute(
                "SELECT status, COUNT(*) n FROM reports GROUP BY status"
            ).fetchall()
        }

    return {
        "reports": [_report_row(r) for r in rows],
        "counts": {
            "unverified": counts.get("unverified", 0),
            "verified": counts.get("verified", 0),
            "rejected": counts.get("rejected", 0),
            "total": sum(counts.values()),
        },
        # Stated in the payload, not only in the UI, so any consumer of this
        # API inherits the rule rather than re-deciding it.
        "trigger_rule": (
            "Only volunteer-verified reports may count toward an escalation "
            "trigger. Unverified and rejected reports never do."
        ),
    }


@router.post("/api/reports", status_code=201)
async def create_report(
    kind: str = Form(...),
    lat: float = Form(...),
    lon: float = Form(...),
    locality: str | None = Form(default=None),
    description: str | None = Form(default=None),
    reporter: str | None = Form(default=None),
    channel: str = Form(default="web"),
    photo: UploadFile | None = File(default=None),
) -> dict:
    """
    Intake. Multipart, because a report may carry a photograph.

    A new report is ALWAYS `unverified`. There is no parameter that lets a
    caller submit something pre-verified.
    """
    if kind not in REPORT_KINDS:
        raise HTTPException(
            400, f"unknown kind {kind!r}; expected one of {REPORT_KINDS}"
        )
    if not (-90 <= lat <= 90) or not (-180 <= lon <= 180):
        raise HTTPException(400, "lat/lon out of range")

    stored: Path | None = None
    if photo is not None and photo.filename:
        stored, _ = await _store_upload(photo, config.UPLOAD_DIR, "report")

    public_id = f"RPT-{uuid.uuid4().hex[:10].upper()}"

    with connect(write=True) as conn:
        cell_id = _cell_containing(conn, lat, lon)
        conn.execute(
            "INSERT INTO reports (public_id, created_at, kind, locality, lat, "
            "lon, cell_id, description, photo_path, reporter, channel, status) "
            "VALUES (:public_id, :created_at, :kind, :locality, :lat, :lon, "
            ":cell_id, :description, :photo_path, :reporter, :channel, "
            "'unverified')",
            {
                "public_id": public_id,
                "created_at": now_iso(),
                "kind": kind,
                "locality": (locality or "").strip() or None,
                "lat": lat,
                "lon": lon,
                "cell_id": cell_id,
                "description": (description or "").strip() or None,
                "photo_path": str(stored) if stored else None,
                "reporter": (reporter or "").strip() or None,
                "channel": channel,
            },
        )
        audit(
            conn,
            reporter or "public",
            "report.create",
            public_id,
            json.dumps({"kind": kind, "cell_id": cell_id, "channel": channel}),
        )
        row = conn.execute(
            "SELECT * FROM reports WHERE public_id = ?", (public_id,)
        ).fetchone()

    return {
        "report": _report_row(row),
        "note": (
            "Logged as unverified. It cannot contribute to an escalation "
            "trigger until a volunteer verifies it."
        ),
    }


@router.post("/api/reports/{public_id}/verdict")
def verify_report(public_id: str, body: ReportVerdict) -> dict:
    """
    A volunteer verifies or rejects a report.

    Terminal: a report that has already been judged cannot be re-judged here,
    so the queue cannot be quietly reversed.
    """
    with connect(write=True) as conn:
        row = conn.execute(
            "SELECT * FROM reports WHERE public_id = ?", (public_id,)
        ).fetchone()
        if row is None:
            raise HTTPException(404, f"no report {public_id!r}")
        if row["status"] != "unverified":
            raise HTTPException(
                409,
                f"report {public_id} is already {row['status']}; "
                "a judged report cannot be re-judged",
            )
        conn.execute(
            "UPDATE reports SET status = ?, verified_by = ?, verified_at = ?, "
            "reject_reason = ? WHERE public_id = ?",
            (
                body.status,
                body.volunteer,
                now_iso(),
                body.reason if body.status == "rejected" else None,
                public_id,
            ),
        )
        audit(conn, body.volunteer, f"report.{body.status}", public_id, body.reason)
        updated = conn.execute(
            "SELECT * FROM reports WHERE public_id = ?", (public_id,)
        ).fetchone()
        verified_in_cell = conn.execute(
            "SELECT COUNT(*) n FROM reports "
            "WHERE cell_id IS ? AND status = 'verified'",
            (updated["cell_id"],),
        ).fetchone()["n"]

    return {
        "report": _report_row(updated),
        "verified_in_cell": verified_in_cell,
        "counts_toward_trigger": body.status == "verified",
    }


# ---------------------------------------------------------------------------
# Camera network
# ---------------------------------------------------------------------------


@router.get("/api/cameras/status")
def camera_status() -> dict:
    """What the detector is, and whether it is actually running."""
    return {"detector": detector.detector_status(), "feed_status": "pending"}


@router.post("/api/cameras/frames", status_code=201)
async def upload_frame(
    frame: UploadFile = File(...),
    station: str | None = Form(default=None),
) -> dict:
    """
    Accept a camera frame and run the active detector over it.

    On this machine the active detector is the stub, so the response carries
    `inference_ran: false`, an empty detection list and the reason. The upload
    is real -- the file is stored outside the repository -- so the endpoint
    can be exercised end to end without anything being invented.
    """
    path, size = await _store_upload(
        frame, config.UPLOAD_DIR / "frames", "frame"
    )
    runner = detector.active_detector()
    result = runner.detect(path)

    try:
        with connect(write=True) as conn:
            audit(
                conn,
                station or "camera",
                "camera.frame",
                path.stem,
                json.dumps({"status": result.status, "detector": runner.name}),
            )
    except DatabaseUnavailable:
        pass  # the upload succeeded; the audit row is best-effort

    return {
        "upload_id": path.stem,
        "bytes": size,
        "station": station,
        "stored_outside_repo": True,
        "result": result.as_dict(),
        "detector": detector.detector_status(),
    }


# ---------------------------------------------------------------------------
# Recipient groups (/admin)
# ---------------------------------------------------------------------------


def _group(row: sqlite3.Row) -> dict:
    out = dict(row)
    out["enabled"] = bool(out["enabled"])
    return out


@router.post("/api/recipients", status_code=201)
def create_recipient(body: RecipientUpsert) -> dict:
    with connect(write=True) as conn:
        cursor = conn.execute(
            "INSERT INTO recipient_groups (tier, name, channel, target, enabled) "
            "VALUES (?, ?, ?, ?, ?)",
            (body.tier, body.name, body.channel, body.target, int(body.enabled)),
        )
        audit(conn, body.operator, "recipient.create", body.name, body.tier)
        row = conn.execute(
            "SELECT id, tier, name, channel, target, enabled "
            "FROM recipient_groups WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()
    return {"group": _group(row)}


@router.put("/api/recipients/{group_id}")
def update_recipient(group_id: int, body: RecipientUpsert) -> dict:
    with connect(write=True) as conn:
        if conn.execute(
            "SELECT 1 FROM recipient_groups WHERE id = ?", (group_id,)
        ).fetchone() is None:
            raise HTTPException(404, f"no recipient group {group_id}")
        conn.execute(
            "UPDATE recipient_groups SET tier = ?, name = ?, channel = ?, "
            "target = ?, enabled = ? WHERE id = ?",
            (
                body.tier,
                body.name,
                body.channel,
                body.target,
                int(body.enabled),
                group_id,
            ),
        )
        audit(conn, body.operator, "recipient.update", body.name, body.tier)
        row = conn.execute(
            "SELECT id, tier, name, channel, target, enabled "
            "FROM recipient_groups WHERE id = ?",
            (group_id,),
        ).fetchone()
    return {"group": _group(row)}


@router.delete("/api/recipients/{group_id}")
def delete_recipient(group_id: int, operator: str = Query(min_length=2)) -> dict:
    with connect(write=True) as conn:
        row = conn.execute(
            "SELECT name FROM recipient_groups WHERE id = ?", (group_id,)
        ).fetchone()
        if row is None:
            raise HTTPException(404, f"no recipient group {group_id}")
        conn.execute("DELETE FROM recipient_groups WHERE id = ?", (group_id,))
        audit(conn, operator, "recipient.delete", row["name"], None)
    return {"deleted": group_id}


# ---------------------------------------------------------------------------
# Tier recomputation (/admin)
# ---------------------------------------------------------------------------


@router.post("/api/thresholds/recompute")
def recompute_tiers(body: RecomputeRequest) -> dict:
    """
    Re-derive every cell's tier from the TUNED thresholds.

    What this does NOT do matters as much as what it does. The pipeline's
    `BASELINES` -- 685 cells, tiers 21/55/123/486, 51 habitat triggers, the
    section 0c figures -- is the shipped validation reference. It lives in the
    source tree and is never written to. This endpoint rewrites the `tier`
    column of the OPERATOR database only, and returns the shipped counts
    beside the tuned ones so any divergence is visible rather than silent.

    `python -m pipeline.ingest --validate` therefore stays green after any
    amount of tuning.
    """
    with connect(write=True) as conn:
        tuned = get_thresholds(conn)
        exposures = [
            r["exposure"]
            for r in conn.execute(
                "SELECT exposure FROM cells WHERE exposure IS NOT NULL"
            ).fetchall()
        ]
        if not exposures:
            raise HTTPException(409, "no exposure scores to rank")

        cutoffs = derive.tier_cutoffs(exposures, tuned)
        counts = {"green": 0, "yellow": 0, "orange": 0, "red": 0}
        changed = 0
        for row in conn.execute(
            "SELECT cell_id, exposure, tier FROM cells"
        ).fetchall():
            tier = cutoffs.tier_for(row["exposure"])
            counts[tier] += 1
            if tier != row["tier"]:
                changed += 1
                conn.execute(
                    "UPDATE cells SET tier = ?, tier_label = ? WHERE cell_id = ?",
                    (tier, derive.TIER_LABELS[tier], row["cell_id"]),
                )

        habitat_threshold = tuned.get(
            "habitat_ndvi_loss", derive.DEFAULT_THRESHOLDS["habitat_ndvi_loss"]
        )
        habitat_fired = 0
        for row in conn.execute(
            "SELECT cell_id, ndvi_loss, trigger_habitat FROM cells"
        ).fetchall():
            fired = derive.habitat_trigger(row["ndvi_loss"], habitat_threshold)
            if fired:
                habitat_fired += 1
            stored = None if fired is None else int(fired)
            if stored != row["trigger_habitat"]:
                conn.execute(
                    "UPDATE cells SET trigger_habitat = ? WHERE cell_id = ?",
                    (stored, row["cell_id"]),
                )

        audit(
            conn,
            body.operator,
            "tiers.recompute",
            "cells",
            json.dumps(
                {"changed": changed, "counts": counts, "habitat_fired": habitat_fired}
            ),
        )

    shipped = ingest.BASELINES["NETRA_register_spine"]
    return {
        "changed": changed,
        "counts": counts,
        "cutoffs": {
            "red": round(cutoffs.red, 4),
            "orange": round(cutoffs.orange, 4),
            "yellow": round(cutoffs.yellow, 4),
            "percentiles": cutoffs.percentiles,
        },
        "habitat_threshold": habitat_threshold,
        "habitat_fired": habitat_fired,
        "baseline": {
            "label": shipped["label"],
            "tier_counts": shipped["tier_counts"],
            "habitat_triggers": shipped["habitat_triggers"],
            "note": (
                "The shipped baseline is the validation reference and was not "
                "modified. Tuned values are stored separately, in the operator "
                "database."
            ),
        },
    }


@router.get("/api/pipeline")
def pipeline_runs(limit: int = Query(default=10, ge=1, le=100)) -> dict:
    """Run history and last-sync per layer, for /admin."""
    with connect() as conn:
        runs = rows_to_dicts(
            conn.execute(
                "SELECT * FROM pipeline_runs ORDER BY id DESC LIMIT ?", (limit,)
            ).fetchall()
        )
        layers = rows_to_dicts(
            conn.execute("SELECT * FROM layers ORDER BY status, key").fetchall()
        )
    return {
        "runs": runs,
        "layers": layers,
        "command": "python -m pipeline.ingest --validate",
        "grid_extent": ref.GRID_EXTENT_LIMITATION,
        "note": (
            "The pipeline is run from the command line, deliberately. It "
            "rewrites cells.geojson and every source table, which is not an "
            "action to put behind a web button on an operations console."
        ),
    }
