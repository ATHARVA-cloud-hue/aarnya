"""
Aarnya data pipeline.

Reads the register spine shapefile (EPSG:32643), reprojects to EPSG:4326,
computes the derived metrics from section 6 of the build brief, and writes:

  * web/public/data/cells.geojson   -- bundled with the app so it renders
                                       fully offline
  * web/public/data/meta.json       -- distributions, cut-offs, provenance
  * data/processed/netra.sqlite     -- cells, thresholds, reports, alerts,
                                       dispatch log, audit trail

Idempotent and re-runnable: the database is rebuilt from source each run, but
operator-created rows (reports, alerts, dispatch log, audit) are preserved
across runs unless --reset is passed.

    python pipeline/ingest.py --validate     # assert the section 0c invariants
    python pipeline/ingest.py --reset        # also wipe operator tables

This module intentionally depends only on the standard library. The pandas and
pyproj wheels cannot load on this machine (blocked by a Windows Application
Control policy), so the shapefile reader and the UTM conversion are
implemented from their specifications in shapefile_reader.py and
projection.py, each with its own self-test.
"""

from __future__ import annotations

import argparse
import json
import math
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

import corridors  # noqa: E402
import derive  # noqa: E402
import model  # noqa: E402
import projection  # noqa: E402
import reference  # noqa: E402
from shapefile_reader import read_dbf, read_polygons  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SOURCE = Path(
    r"C:\Users\Atharva Wadekar\OneDrive\Documents\Climate Change"
)
SPINE_STEM = "NETRA_register_spine"

GEOJSON_OUT = ROOT / "web" / "public" / "data" / "cells.geojson"
META_OUT = ROOT / "web" / "public" / "data" / "meta.json"
REFERENCE_OUT = ROOT / "web" / "public" / "data" / "reference.json"
DB_OUT = ROOT / "data" / "processed" / "netra.sqlite"

SOURCE_CRS = "EPSG:32643"
TARGET_CRS = "EPSG:4326"
UTM_ZONE = 43

# ---------------------------------------------------------------------------
# Validation baseline.
#
# These are the section 0c invariants for the CURRENT register spine, which is
# clipped to the protected areas plus a 2 km buffer. They are a named baseline
# rather than hard constants so a wider-buffer export can be dropped in later
# without a code change: pass --source-stem (and, if you want the new figures
# enforced, --baseline none or a new entry in BASELINES). When the stem is not
# a known baseline, the structural checks still run -- row counts agree,
# geometry closes, cells are 1 km, nulls stay null -- and the observed
# statistics are printed so they can be adopted as the new baseline.
# ---------------------------------------------------------------------------

BASELINES: dict[str, dict[str, Any]] = {
    "NETRA_register_spine": {
        "label": "register spine, protected areas + 2 km buffer",
        "buffer_km": 2.0,
        "cells": 685,
        # field -> (min, max, mean)
        "fields": {
            "ndvi_loss": (-0.0764, 0.1297, 0.0028),
            "forest": (0.0, 1.0, 0.521),
            "builtup": (0.0, 0.927, 0.164),
            "pop": (2.14, 546.08, 90.7),
            "people": (0.0, 54608.0, 9046.0),
            "slope": (0.0, 27.41, 6.61),
        },
        "total_population": 6_196_391,
        "null_ndvi": 4,
        # Centroid bbox, as quoted in section 0c of the brief. The figures
        # came from the Earth Engine CSV export, which carries one centroid
        # per cell, so this is the box to compare against -- not the polygon
        # bbox, which sits half a cell further out on every side.
        "centroid_bbox": (72.82257, 19.11108, 73.02499, 19.52651),
        "tier_counts": {"red": 21, "orange": 55, "yellow": 123, "green": 486},
        "habitat_triggers": 51,
    }
}


# ---------------------------------------------------------------------------
# Driver-model baseline.
#
# The headline figures the /forecast route publishes, pinned so they cannot
# drift silently. `tol` is the absolute tolerance each figure is checked to.
#
# These are NOT aspirational targets. Two of them are deliberately bad --
# cv_spatial_r2 is negative, and the residual Moran's I is still strongly
# positive -- because the honest finding of this model is that it fails when
# asked to generalise to an unseen region. If a future change made those
# numbers "better" without a multi-year panel behind it, that would be the
# regression worth catching.
#
# When the multi-year panel lands, add a second entry here rather than editing
# this one, the same way a wider-buffer spine gets its own baseline.
# ---------------------------------------------------------------------------

FORECAST_BASELINE: dict[str, Any] = {
    "label": "single-period driver model, 685-cell spine, 681 scored",
    "n_cells_scored": 681,
    "n_cells_dropped": 4,
    "tol": 0.02,
    "figures": {
        "r2_explanatory": 0.154,
        "r2_exogenous": 0.183,
        "r2_spatial": 0.206,
        "moran_outcome": 0.358,
        "moran_residual_ols": 0.257,
        "moran_residual_slx": 0.237,
        "logit_auc": 0.836,
        "logit_pseudo_r2": 0.215,
        "cv_random_r2": 0.126,
        "cv_spatial_r2": -0.442,
    },
    # Standardised betas, exogenous spec. The signs matter more than the
    # magnitudes: a flipped sign is a broken model, not a drifted one.
    "drivers": {
        "nbr_builtup": -0.501,
        "nbr_people": 0.311,
        "forest_base": -0.260,
        "dist_edge": -0.117,
        "slope": -0.082,
    },
    #: Slope must stay the top permutation-importance driver. It is the one
    #: result that survives every specification.
    "top_importance": "slope",
    #: Odds multiplier per +1 SD of slope in the occurrence model.
    "slope_odds_ratio": 0.033,
    "slope_odds_tol": 0.02,
}

# Kept as module-level names because the tests and the API read them.
EXPECTED_CELLS = BASELINES["NETRA_register_spine"]["cells"]
EXPECTED = BASELINES["NETRA_register_spine"]["fields"]
EXPECTED_TOTAL_POPULATION = BASELINES["NETRA_register_spine"]["total_population"]
EXPECTED_NULL_NDVI = BASELINES["NETRA_register_spine"]["null_ndvi"]
EXPECTED_BBOX = BASELINES["NETRA_register_spine"]["centroid_bbox"]
EXPECTED_TIER_COUNTS = BASELINES["NETRA_register_spine"]["tier_counts"]
EXPECTED_HABITAT_TRIGGERS = BASELINES["NETRA_register_spine"]["habitat_triggers"]

# Operator-created tables, preserved across a normal re-run.
OPERATOR_TABLES = ("reports", "alerts", "dispatch_log", "audit")

#: Radius used to ask whether a documented event happened at the edge of a
#: flagged area. Collared-leopard studies in this landscape report nightly
#: movements of a few kilometres, so a single 1 km cell is too narrow a test.
INCIDENT_NEIGHBOURHOOD_KM = 2.0


class IngestError(RuntimeError):
    pass


def log(message: str) -> None:
    print(f"  {message}", flush=True)


def _use_utf8_console() -> None:
    """
    Windows consoles default to cp1252, which cannot encode the characters
    used in source citations and locality names. Reconfigure rather than let
    a print() kill a successful ingest.
    """
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass


# ---------------------------------------------------------------------------
# Read
# ---------------------------------------------------------------------------


def load_spine(
    source: Path, stem: str = SPINE_STEM
) -> tuple[list, list[dict[str, Any]]]:
    """
    Read a register spine by basename. Any .shp/.dbf pair carrying the six
    expected attribute columns works, which is how a wider-buffer export is
    adopted without touching code.
    """
    shp = source / f"{stem}.shp"
    dbf = source / f"{stem}.dbf"
    for path in (shp, dbf):
        if not path.exists():
            available = sorted(
                p.stem for p in source.glob("*.shp")
            ) if source.is_dir() else []
            hint = (
                f"\n  Spines present in that folder: {', '.join(available)}"
                if available
                else ""
            )
            raise IngestError(
                f"missing source file {path}\n"
                f"  The register spine needs both {stem}.shp and "
                f"{stem}.dbf in {source}.{hint}"
            )

    log(f"reading {shp.name} ({shp.stat().st_size // 1024} KB)")
    polygons = read_polygons(shp)
    log(f"reading {dbf.name} ({dbf.stat().st_size // 1024} KB)")
    fields, rows = read_dbf(dbf)
    log(
        f"geometry records: {len(polygons)} | attribute rows: {len(rows)} | "
        f"fields: {', '.join(f.name for f in fields)}"
    )

    if len(polygons) != len(rows):
        raise IngestError(
            f"the .shp has {len(polygons)} polygons but the .dbf has "
            f"{len(rows)} rows -- they cannot be joined on record order"
        )

    required = {"pop", "forest", "slope", "builtup", "people", "ndvi_loss"}
    present = {f.name for f in fields}
    missing = required - present
    if missing:
        raise IngestError(
            f"the .dbf is missing expected columns: {sorted(missing)}"
        )

    return polygons, rows


# ---------------------------------------------------------------------------
# Transform
# ---------------------------------------------------------------------------


def build_cells(polygons: list, rows: list[dict[str, Any]]) -> list[dict]:
    """
    Join geometry to attributes on record order, reproject, and compute the
    derived fields. The join is by record order, which the shapefile spec
    guarantees matches .dbf row order 1-for-1; the row counts were already
    asserted equal.
    """
    cells: list[dict] = []

    for index, (poly, attrs) in enumerate(zip(polygons, rows), start=1):
        # Reproject every ring vertex from UTM 43N to WGS84.
        rings_wgs: list[list[list[float]]] = []
        for ring in poly.rings:
            converted = [
                [round(lon, 7), round(lat, 7)]
                for lon, lat in (
                    projection.utm_to_lonlat(x, y, zone=UTM_ZONE)
                    for x, y in ring
                )
            ]
            if converted[0] != converted[-1]:
                converted.append(converted[0])
            rings_wgs.append(converted)

        cx_utm, cy_utm = poly.centroid()
        lon, lat = projection.utm_to_lonlat(cx_utm, cy_utm, zone=UTM_ZONE)

        # A stable, reproducible grid reference from the cell's own UTM
        # position: column from easting, row from northing, both in km.
        xs = [p[0] for ring in poly.rings for p in ring]
        ys = [p[1] for ring in poly.rings for p in ring]
        grid_col = int(round(min(xs) / 1000.0))
        grid_row = int(round(min(ys) / 1000.0))

        forest = attrs.get("forest")
        builtup = attrs.get("builtup")
        slope = attrs.get("slope")
        pop = attrs.get("pop")
        people = attrs.get("people")
        ndvi_loss = attrs.get("ndvi_loss")

        interface = derive.interface_index(forest, builtup)
        exposure, partial = derive.exposure_score(
            interface, ndvi_loss, people
        )
        resistance = derive.resistance_score(builtup, forest, slope)

        locality, locality_km = derive.nearest(
            lon, lat, reference.LOCALITIES
        )
        incident, incident_km = derive.nearest(
            lon, lat, reference.INCIDENTS
        )

        cells.append(
            {
                "cell_id": f"C{index:03d}",
                "row_index": index,
                "grid_col": grid_col,
                "grid_row": grid_row,
                "grid_ref": f"{grid_col}/{grid_row}",
                "lon": round(lon, 6),
                "lat": round(lat, 6),
                "utm_easting": round(cx_utm, 1),
                "utm_northing": round(cy_utm, 1),
                "pop": pop,
                "people": people,
                "forest": forest,
                "builtup": builtup,
                "slope": slope,
                "ndvi_loss": ndvi_loss,
                "ndvi_missing": ndvi_loss is None,
                "interface": None if interface is None else round(interface, 6),
                "exposure": None if exposure is None else round(exposure, 3),
                "exposure_partial": partial,
                "resistance": None if resistance is None else round(resistance, 3),
                "trigger_habitat": derive.habitat_trigger(ndvi_loss),
                # Both pending feeds. Never guessed, never seeded.
                "trigger_presence": None,
                "trigger_reports": None,
                "nearest_locality": locality["name"] if locality else None,
                "nearest_locality_km": (
                    None if locality_km is None else round(locality_km, 2)
                ),
                "nearest_incident": (
                    incident["incident_id"] if incident else None
                ),
                "nearest_incident_place": incident["place"] if incident else None,
                "nearest_incident_km": (
                    None if incident_km is None else round(incident_km, 2)
                ),
                "rings": rings_wgs,
            }
        )

    return cells


def assign_tiers(
    cells: list[dict], thresholds: dict[str, float] | None = None
) -> derive.TierCutoffs:
    """Assign a tier to every cell from percentiles of the real distribution."""
    exposures = [c["exposure"] for c in cells if c["exposure"] is not None]
    if not exposures:
        raise IngestError("no cell produced an exposure score")
    cutoffs = derive.tier_cutoffs(exposures, thresholds)

    ranked = sorted(
        (c for c in cells if c["exposure"] is not None),
        key=lambda c: c["exposure"],
        reverse=True,
    )
    for rank, cell in enumerate(ranked, start=1):
        cell["exposure_rank"] = rank
    for cell in cells:
        cell.setdefault("exposure_rank", None)
        cell["tier"] = cutoffs.tier_for(cell["exposure"])
        cell["tier_label"] = derive.TIER_LABELS[cell["tier"]]

    return cutoffs


# ---------------------------------------------------------------------------
# Statistics and validation
# ---------------------------------------------------------------------------


def field_stats(cells: list[dict], name: str) -> dict:
    values = [c[name] for c in cells if c[name] is not None]
    nulls = len(cells) - len(values)
    if not values:
        return {"field": name, "count": 0, "nulls": nulls}
    return {
        "field": name,
        "count": len(values),
        "nulls": nulls,
        "min": min(values),
        "max": max(values),
        "mean": sum(values) / len(values),
        "sum": sum(values),
        "p25": derive.percentile(values, 25),
        "p50": derive.percentile(values, 50),
        "p75": derive.percentile(values, 75),
        "p95": derive.percentile(values, 95),
    }


def histogram(cells: list[dict], name: str, bins: int = 24) -> list[dict]:
    values = [c[name] for c in cells if c[name] is not None]
    if not values:
        return []
    lo, hi = min(values), max(values)
    if hi == lo:
        return [{"from": lo, "to": hi, "count": len(values)}]
    width = (hi - lo) / bins
    counts = [0] * bins
    for v in values:
        idx = int((v - lo) / width)
        counts[min(idx, bins - 1)] += 1
    return [
        {
            "from": round(lo + i * width, 6),
            "to": round(lo + (i + 1) * width, 6),
            "mid": round(lo + (i + 0.5) * width, 6),
            "count": counts[i],
        }
        for i in range(bins)
    ]


def bbox_of(cells: list[dict]) -> tuple[float, float, float, float]:
    """Bounding box of the cell polygons -- what the map must fit."""
    lons = [p[0] for c in cells for ring in c["rings"] for p in ring]
    lats = [p[1] for c in cells for ring in c["rings"] for p in ring]
    return (min(lons), min(lats), max(lons), max(lats))


def centroid_bbox_of(cells: list[dict]) -> tuple[float, float, float, float]:
    """
    Bounding box of the cell centroids.

    This is the box section 0c of the brief quotes, because those figures came
    from the Earth Engine CSV export, which carries one centroid coordinate
    pair per cell rather than polygon rings. It sits exactly half a cell
    (about 500 m) inside the polygon bounding box on every side, and matching
    it to five decimal places is the check that confirms this pipeline's
    EPSG:32643 -> EPSG:4326 conversion against the GDAL-based toolchain that
    produced the brief's numbers.
    """
    lons = [c["lon"] for c in cells]
    lats = [c["lat"] for c in cells]
    return (min(lons), min(lats), max(lons), max(lats))


def validate_structure(cells: list[dict]) -> list[str]:
    """
    Checks that must hold for ANY register spine, whatever its extent or
    buffer. These never need updating when a wider export is dropped in.
    """
    problems: list[str] = []

    if not cells:
        problems.append("no cells were produced")
        return problems

    for cell in cells:
        if not cell["rings"]:
            problems.append(f"{cell['cell_id']}: no geometry")
            continue
        for ring in cell["rings"]:
            if ring[0] != ring[-1]:
                problems.append(f"{cell['cell_id']}: unclosed ring")
                break
            if len(ring) < 4:
                problems.append(f"{cell['cell_id']}: degenerate ring")
                break

    # 1 km cells: every side within a few percent of a kilometre.
    for cell in cells:
        ring = cell["rings"][0]
        lons = [p[0] for p in ring]
        lats = [p[1] for p in ring]
        mid = sum(lats) / len(lats)
        width = (max(lons) - min(lons)) * 111.320 * math.cos(math.radians(mid))
        height = (max(lats) - min(lats)) * 110.574
        if not (0.9 <= width <= 1.1 and 0.9 <= height <= 1.1):
            problems.append(
                f"{cell['cell_id']}: {width:.3f} x {height:.3f} km, "
                "expected a 1 km cell"
            )
            break

    ids = [c["cell_id"] for c in cells]
    if len(set(ids)) != len(ids):
        problems.append("cell ids are not unique")

    # Shares are shares; nulls stay null.
    for cell in cells:
        for name in ("forest", "builtup"):
            v = cell[name]
            if v is not None and not (0.0 <= v <= 1.0):
                problems.append(f"{cell['cell_id']}: {name} is {v}, not a share")
                break

    # A pending feed must never arrive carrying data.
    for cell in cells:
        if cell["trigger_presence"] is not None or cell["trigger_reports"] is not None:
            problems.append(
                f"{cell['cell_id']}: a pending trigger has a value -- "
                "pending feeds must stay null"
            )
            break

    # Every cell must be rankable, and nulls must not have been coerced.
    for cell in cells:
        if cell["ndvi_missing"] and cell["ndvi_loss"] is not None:
            problems.append(
                f"{cell['cell_id']}: flagged missing but ndvi_loss is "
                f"{cell['ndvi_loss']} -- a null was coerced"
            )
            break
        if cell["tier"] not in derive.TIER_ORDER:
            problems.append(f"{cell['cell_id']}: unknown tier {cell['tier']}")
            break

    return problems


def validate_forecast(
    bundle: dict[str, Any], baseline: dict[str, Any] = FORECAST_BASELINE
) -> list[str]:
    """
    Check a driver-model run against FORECAST_BASELINE.

    Returns human-readable problems; empty means the model reproduced its
    shipped figures. Called by the pipeline and by the test suite, so the
    numbers on /forecast cannot drift without something going red.
    """
    problems: list[str] = []
    tol = baseline["tol"]

    if bundle["n_cells_scored"] != baseline["n_cells_scored"]:
        problems.append(
            f"scored {bundle['n_cells_scored']} cells, "
            f"expected {baseline['n_cells_scored']}"
        )
    if bundle["n_cells_dropped"] != baseline["n_cells_dropped"]:
        problems.append(
            f"dropped {bundle['n_cells_dropped']} no-data cells, "
            f"expected {baseline['n_cells_dropped']}"
        )

    by_spec = {row["spec"]: row["r2"] for row in bundle["variance_explained"]}
    sa = bundle["spatial_autocorrelation"]
    observed = {
        "r2_explanatory": by_spec.get("explanatory"),
        "r2_exogenous": by_spec.get("exogenous"),
        "r2_spatial": by_spec.get("spatial"),
        "moran_outcome": sa["outcome"]["moran_i"],
        "moran_residual_ols": sa["residual_ols"]["moran_i"],
        "moran_residual_slx": sa["residual_slx"]["moran_i"],
        "logit_auc": bundle["occurrence_model"]["auc"],
        "logit_pseudo_r2": bundle["occurrence_model"]["pseudo_r2"],
        "cv_random_r2": bundle["cross_validation"]["random"]["r2"],
        "cv_spatial_r2": bundle["cross_validation"]["spatial"]["r2"],
    }
    for name, expected in baseline["figures"].items():
        got = observed.get(name)
        if got is None:
            problems.append(f"forecast: {name} missing from the bundle")
        elif abs(got - expected) > tol:
            problems.append(
                f"forecast: {name} is {got:+.4f}, expected ~{expected:+.4f} "
                f"(tolerance {tol})"
            )

    betas = {row["name"]: row["beta"] for row in bundle["drivers"]}
    for name, expected in baseline["drivers"].items():
        got = betas.get(name)
        if got is None:
            problems.append(f"forecast: driver {name} missing")
        elif (got < 0) != (expected < 0):
            problems.append(
                f"forecast: driver {name} sign flipped "
                f"({got:+.3f} vs expected {expected:+.3f})"
            )
        elif abs(got - expected) > tol:
            problems.append(
                f"forecast: driver {name} beta {got:+.3f}, "
                f"expected ~{expected:+.3f}"
            )

    top = bundle["importance"][0]["name"] if bundle["importance"] else None
    if top != baseline["top_importance"]:
        problems.append(
            f"forecast: top driver by permutation importance is {top!r}, "
            f"expected {baseline['top_importance']!r}"
        )

    slope_odds = next(
        (
            row["odds_ratio"]
            for row in bundle["occurrence_model"]["odds"]
            if row["name"] == "slope"
        ),
        None,
    )
    if slope_odds is None:
        problems.append("forecast: slope missing from the occurrence model")
    elif abs(slope_odds - baseline["slope_odds_ratio"]) > baseline["slope_odds_tol"]:
        problems.append(
            f"forecast: slope odds ratio {slope_odds:.3f}, "
            f"expected ~{baseline['slope_odds_ratio']:.3f}"
        )

    # The honest finding itself is part of the contract: random folds must
    # score better than spatial blocks, and spatial blocks must be negative.
    if observed["cv_spatial_r2"] is not None and observed["cv_spatial_r2"] >= 0:
        problems.append(
            "forecast: spatial-block CV is no longer negative; the page claims "
            "the model fails on held-out regions, so verify before shipping"
        )
    if (
        observed["cv_random_r2"] is not None
        and observed["cv_spatial_r2"] is not None
        and observed["cv_random_r2"] <= observed["cv_spatial_r2"]
    ):
        problems.append(
            "forecast: random folds no longer flatter the model relative to "
            "spatial blocks; the leakage finding would need restating"
        )

    return problems


def validate_baseline(
    cells: list[dict], baseline: dict[str, Any]
) -> list[str]:
    """
    Compare the ingest against a named baseline's verified figures (section 0c
    of the brief, for the 2 km-buffer spine). Returns human-readable problems;
    empty means the ingest reproduces them.
    """
    problems: list[str] = []

    expected_cells = baseline["cells"]
    if len(cells) != expected_cells:
        problems.append(
            f"cell count is {len(cells)}, expected {expected_cells}"
        )

    for name, (exp_min, exp_max, exp_mean) in baseline["fields"].items():
        stats = field_stats(cells, name)
        if not stats.get("count"):
            problems.append(f"{name}: no values at all")
            continue
        # Tolerances: the brief quotes figures rounded to 3-4 significant
        # digits, so compare at that precision rather than exactly.
        tol_bound = max(abs(exp_max - exp_min) * 0.005, 0.0015)
        tol_mean = max(abs(exp_mean) * 0.01, 0.0015)
        if abs(stats["min"] - exp_min) > tol_bound:
            problems.append(
                f"{name}: min {stats['min']:.6g}, expected ~{exp_min:.6g}"
            )
        if abs(stats["max"] - exp_max) > tol_bound:
            problems.append(
                f"{name}: max {stats['max']:.6g}, expected ~{exp_max:.6g}"
            )
        if abs(stats["mean"] - exp_mean) > tol_mean:
            problems.append(
                f"{name}: mean {stats['mean']:.6g}, expected ~{exp_mean:.6g}"
            )

    nulls = sum(1 for c in cells if c["ndvi_loss"] is None)
    if nulls != baseline["null_ndvi"]:
        problems.append(
            f"{nulls} cells have a null ndvi_loss, expected "
            f"{baseline['null_ndvi']}"
        )

    total_pop = sum(c["people"] for c in cells if c["people"] is not None)
    expected_pop = baseline["total_population"]
    if abs(total_pop - expected_pop) > expected_pop * 0.001:
        problems.append(
            f"total population {total_pop:,.0f}, expected ~{expected_pop:,}"
        )

    centroid_bbox = centroid_bbox_of(cells)
    for got, want, axis in zip(
        centroid_bbox,
        baseline["centroid_bbox"],
        ("min lon", "min lat", "max lon", "max lat"),
    ):
        if abs(got - want) > 1e-4:
            problems.append(
                f"centroid bbox {axis} is {got:.5f}, expected ~{want:.5f}"
            )

    counts = tier_counts(cells)
    for tier, expected in baseline["tier_counts"].items():
        got = counts.get(tier, 0)
        if abs(got - expected) > 2:
            problems.append(f"tier {tier}: {got} cells, expected ~{expected}")

    fired = sum(1 for c in cells if c["trigger_habitat"] is True)
    if abs(fired - baseline["habitat_triggers"]) > 2:
        problems.append(
            f"habitat trigger fires on {fired} cells, expected "
            f"~{baseline['habitat_triggers']}"
        )

    return problems


def null_ndvi_detail(cells: list[dict]) -> list[dict[str, Any]]:
    """
    The cells with no NDVI measurement, and the evidence for why.

    Step 4 of the method masks to pixels that were vegetated in the baseline
    season, so a cell with nothing vegetated to begin with has no valid pixel
    left and comes out null. The reason is READ OFF each cell's own attributes
    rather than asserted: open water shows zero forest, zero built-up and zero
    population, while a saturated urban cell shows almost all concrete.

    A cell that matches neither pattern is reported as unclassified rather
    than forced into one, so a future spine cannot quietly acquire a wrong
    explanation.
    """
    out: list[dict[str, Any]] = []
    for cell in cells:
        if cell["ndvi_loss"] is not None:
            continue
        forest = cell["forest"] or 0.0
        builtup = cell["builtup"] or 0.0
        people = cell["people"] or 0.0

        if forest <= 0.01 and builtup <= 0.01 and people <= 1.0:
            reason = "open water"
            evidence = (
                "No forest, no built-up and no population recorded: the cell "
                "is water, so there was never vegetation here to lose."
            )
        elif builtup >= 0.75:
            reason = "built over"
            evidence = (
                f"{builtup * 100:.0f}% built-up with {forest * 100:.0f}% tree "
                "cover. Too little prior vegetation survives the step-4 mask "
                "to leave a valid pixel."
            )
        else:
            reason = "unclassified"
            evidence = (
                "No valid pixel after masking, and the cell matches neither "
                "the open-water nor the built-over pattern. Inspect before "
                "quoting a cause."
            )

        out.append(
            {
                "cell_id": cell["cell_id"],
                "grid_ref": cell["grid_ref"],
                "lat": cell["lat"],
                "lon": cell["lon"],
                "forest": cell["forest"],
                "builtup": cell["builtup"],
                "people": cell["people"],
                "nearest_locality": cell["nearest_locality"],
                "nearest_locality_km": cell["nearest_locality_km"],
                "reason": reason,
                "evidence": evidence,
            }
        )
    return out


def tier_counts(cells: list[dict]) -> dict[str, int]:
    counts = {t: 0 for t in derive.TIER_ORDER}
    for c in cells:
        counts[c["tier"]] = counts.get(c["tier"], 0) + 1
    return counts


# ---------------------------------------------------------------------------
# Write
# ---------------------------------------------------------------------------

#: Properties carried into the GeoJSON. Geometry-only fields are dropped to
#: keep the bundled file small, since it ships with the app.
GEOJSON_PROPS = (
    "cell_id", "grid_ref", "lon", "lat",
    "pop", "people", "forest", "builtup", "slope",
    "ndvi_loss", "ndvi_missing",
    "interface", "exposure", "exposure_partial", "exposure_rank",
    "resistance", "tier", "tier_label",
    "trigger_habitat", "trigger_presence", "trigger_reports",
    "nearest_locality", "nearest_locality_km",
    "nearest_incident", "nearest_incident_place", "nearest_incident_km",
)


def write_geojson(cells: list[dict], cutoffs: derive.TierCutoffs) -> None:
    features = []
    for cell in cells:
        features.append(
            {
                "type": "Feature",
                "id": cell["row_index"],
                "geometry": {"type": "Polygon", "coordinates": cell["rings"]},
                "properties": {k: cell[k] for k in GEOJSON_PROPS},
            }
        )
    payload = {
        "type": "FeatureCollection",
        "name": "netra_cells",
        "crs": {
            "type": "name",
            "properties": {"name": "urn:ogc:def:crs:OGC:1.3:CRS84"},
        },
        "bbox": [round(v, 6) for v in bbox_of(cells)],
        "features": features,
    }
    GEOJSON_OUT.parent.mkdir(parents=True, exist_ok=True)
    GEOJSON_OUT.write_text(
        json.dumps(payload, separators=(",", ":")), encoding="utf-8"
    )
    size_kb = GEOJSON_OUT.stat().st_size // 1024
    log(f"wrote {GEOJSON_OUT.relative_to(ROOT)} ({len(features)} features, {size_kb} KB)")


def write_meta(
    cells: list[dict],
    cutoffs: derive.TierCutoffs,
    baseline_name: str = "none",
    baseline: dict[str, Any] | None = None,
) -> None:
    fields = ("ndvi_loss", "forest", "builtup", "pop", "people", "slope",
              "interface", "exposure", "resistance")
    meta = {
        "generated_at": datetime.now(timezone.utc).isoformat(
            timespec="seconds"
        ),
        "cell_count": len(cells),
        "source_crs": SOURCE_CRS,
        "target_crs": TARGET_CRS,
        "bbox": [round(v, 6) for v in bbox_of(cells)],
        "centroid_bbox": [round(v, 6) for v in centroid_bbox_of(cells)],
        "total_population": round(
            sum(c["people"] for c in cells if c["people"] is not None)
        ),
        "stats": {f: field_stats(cells, f) for f in fields},
        "histograms": {
            "ndvi_loss": histogram(cells, "ndvi_loss"),
            "exposure": histogram(cells, "exposure", bins=20),
            "interface": histogram(cells, "interface", bins=20),
        },
        "tier_counts": tier_counts(cells),
        "tier_cutoffs": {
            "red": round(cutoffs.red, 3),
            "orange": round(cutoffs.orange, 3),
            "yellow": round(cutoffs.yellow, 3),
            "percentiles": cutoffs.percentiles,
        },
        "thresholds": derive.DEFAULT_THRESHOLDS,
        "triggers": {
            "habitat": {
                "fired": sum(1 for c in cells if c["trigger_habitat"] is True),
                "no_data": sum(
                    1 for c in cells if c["trigger_habitat"] is None
                ),
                "threshold": derive.DEFAULT_THRESHOLDS["habitat_ndvi_loss"],
            },
            "presence": {"fired": None, "status": "pending"},
            "reports": {"fired": None, "status": "pending"},
        },
        "null_ndvi_cells": [
            c["cell_id"] for c in cells if c["ndvi_loss"] is None
        ],
        "null_ndvi_detail": null_ndvi_detail(cells),
        "layers": reference.LAYERS,
        "escalation_rule": reference.ESCALATION_RULE,
        "baseline": baseline_name,
        "grid_extent": {
            "buffer_km": (
                baseline.get("buffer_km") if baseline
                else reference.GRID_BUFFER_KM
            ),
            "documented_movement_km": reference.DOCUMENTED_MOVEMENT_KM,
            "limitation": reference.GRID_EXTENT_LIMITATION,
            "detail": reference.GRID_EXTENT_DETAIL,
        },
        "incident_neighbourhood_km": INCIDENT_NEIGHBOURHOOD_KM,
    }
    META_OUT.parent.mkdir(parents=True, exist_ok=True)
    META_OUT.write_text(json.dumps(meta, indent=1), encoding="utf-8")
    log(f"wrote {META_OUT.relative_to(ROOT)}")


# Tables derived entirely from the source exports and reference.py. These are
# dropped and rebuilt on every run, which keeps the pipeline idempotent and
# lets the schema evolve without a migration step.
SOURCE_TABLES = ("incidents", "outreach", "localities", "layers", "cells")

def write_reference(cells: list[dict]) -> None:
    """
    Emit the sourced reference data as JSON for the frontend.

    reference.py is the single source of truth for every figure Aarnya puts on
    screen that is not computed from the exports. Serialising it here means
    the UI never carries a second, drifting copy of a sourced number, and
    every fact arrives with its citation attached.
    """
    incidents = []
    for inc in reference.INCIDENTS:
        cell = containing_cell(cells, inc["lon"], inc["lat"])
        near, near_km = derive.nearest(
            inc["lon"],
            inc["lat"],
            [{"lon": c["lon"], "lat": c["lat"], "cell": c} for c in cells],
        )
        near_cell = near["cell"] if near else None
        area = [
            c
            for c in cells
            if c["exposure"] is not None
            and derive.haversine_km(
                inc["lon"], inc["lat"], c["lon"], c["lat"]
            )
            <= INCIDENT_NEIGHBOURHOOD_KM
        ]
        area_max = max(area, key=lambda c: c["exposure"]) if area else None
        incidents.append(
            {
                **inc,
                "cell_id": cell["cell_id"] if cell else None,
                "in_grid": cell is not None,
                "nearest_cell": near_cell["cell_id"] if near_cell else None,
                "nearest_cell_km": (
                    None if near_km is None else round(near_km, 2)
                ),
                "nearest_cell_tier": near_cell["tier"] if near_cell else None,
                "nearest_cell_exposure": (
                    near_cell["exposure"] if near_cell else None
                ),
                "area_radius_km": INCIDENT_NEIGHBOURHOOD_KM,
                "area_cells": len(area),
                "area_max_cell": area_max["cell_id"] if area_max else None,
                "area_max_exposure": (
                    area_max["exposure"] if area_max else None
                ),
                "area_max_tier": area_max["tier"] if area_max else None,
                "area_mean_exposure": (
                    round(sum(c["exposure"] for c in area) / len(area), 2)
                    if area
                    else None
                ),
            }
        )

    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(
            timespec="seconds"
        ),
        "problem_statement": reference.PROBLEM_STATEMENT,
        "core_thesis": reference.CORE_THESIS,
        "restraint_doctrine": reference.RESTRAINT_DOCTRINE,
        "historical_note": reference.HISTORICAL_NOTE,
        "escalation_rule": reference.ESCALATION_RULE,
        "grid_extent": {
            "buffer_km": reference.GRID_BUFFER_KM,
            "documented_movement_km": reference.DOCUMENTED_MOVEMENT_KM,
            "limitation": reference.GRID_EXTENT_LIMITATION,
            "detail": reference.GRID_EXTENT_DETAIL,
        },
        "facts": reference.FACTS,
        "incidents": incidents,
        "outreach": {
            "source": reference.OUTREACH_SOURCE,
            "sessions": reference.OUTREACH_SESSIONS,
        },
        "localities": reference.LOCALITIES,
        "locality_precision_km": reference.LOCALITY_PRECISION_KM,
        "layers": reference.LAYERS,
        "triggers": reference.TRIGGERS,
        "tier_doctrine": reference.TIER_DOCTRINE,
        "message_templates": reference.MESSAGE_TEMPLATES,
        "costs": reference.COSTS,
        "cost_lines": reference.COST_LINES,
        "loop_stages": reference.LOOP_STAGES,
        "ndvi_method_steps": reference.NDVI_METHOD_STEPS,
        "sources": {
            "wcs_report": reference.WCS_REPORT,
            "surve_2022": reference.SURVE_2022,
            "guidebook": reference.GUIDEBOOK,
        },
    }
    REFERENCE_OUT.parent.mkdir(parents=True, exist_ok=True)
    REFERENCE_OUT.write_text(
        json.dumps(payload, indent=1, ensure_ascii=False), encoding="utf-8"
    )
    log(f"wrote {REFERENCE_OUT.relative_to(ROOT)}")


SCHEMA_SOURCE = """
CREATE TABLE cells (
  cell_id               TEXT PRIMARY KEY,
  row_index             INTEGER NOT NULL,
  grid_col              INTEGER NOT NULL,
  grid_row              INTEGER NOT NULL,
  grid_ref              TEXT NOT NULL,
  lon                   REAL NOT NULL,
  lat                   REAL NOT NULL,
  utm_easting           REAL NOT NULL,
  utm_northing          REAL NOT NULL,
  pop                   REAL,
  people                REAL,
  forest                REAL,
  builtup               REAL,
  slope                 REAL,
  ndvi_loss             REAL,
  ndvi_missing          INTEGER NOT NULL,
  interface             REAL,
  exposure              REAL,
  exposure_partial      INTEGER NOT NULL,
  exposure_rank         INTEGER,
  resistance            REAL,
  tier                  TEXT NOT NULL,
  tier_label            TEXT NOT NULL,
  trigger_habitat       INTEGER,
  trigger_presence      INTEGER,
  trigger_reports       INTEGER,
  nearest_locality      TEXT,
  nearest_locality_km   REAL,
  nearest_incident      TEXT,
  nearest_incident_place TEXT,
  nearest_incident_km   REAL,
  geometry              TEXT NOT NULL
);
CREATE INDEX idx_cells_tier ON cells(tier);
CREATE INDEX idx_cells_exposure ON cells(exposure DESC);
CREATE INDEX idx_cells_ndvi ON cells(ndvi_loss DESC);

CREATE TABLE layers (
  key         TEXT PRIMARY KEY,
  label       TEXT NOT NULL,
  status      TEXT NOT NULL,
  source      TEXT NOT NULL,
  detail      TEXT,
  blocker     TEXT,
  last_sync   TEXT
);

CREATE TABLE incidents (
  incident_id TEXT PRIMARY KEY,
  date        TEXT NOT NULL,
  date_label  TEXT NOT NULL,
  place       TEXT NOT NULL,
  lat         REAL NOT NULL,
  lon         REAL NOT NULL,
  kind        TEXT NOT NULL,
  summary     TEXT NOT NULL,
  detail      TEXT,
  source      TEXT NOT NULL,
  -- The cell whose polygon contains the site, or NULL when the site lies
  -- outside the 685-cell grid. Two of the four documented sites do:
  -- Gorai-Uttan and Vasai Fort are west of the grid's western edge. The
  -- nearest cell is recorded for all four so /timeline can cross-reference
  -- every event, with the distance shown rather than hidden.
  cell_id        TEXT REFERENCES cells(cell_id),
  in_grid        INTEGER NOT NULL,
  nearest_cell   TEXT REFERENCES cells(cell_id),
  nearest_cell_km REAL,
  nearest_cell_tier TEXT,
  nearest_cell_exposure REAL,
  -- Neighbourhood statistics within INCIDENT_NEIGHBOURHOOD_KM. A leopard's
  -- range is kilometres, not one 1 km cell, so asking whether the exact cell
  -- is red is the wrong question; asking whether the event happened at the
  -- edge of a flagged area is the right one. Both are shown on /timeline so
  -- the weaker exact-cell match is visible rather than hidden.
  area_cells     INTEGER NOT NULL,
  area_max_exposure REAL,
  area_max_cell  TEXT,
  area_max_tier  TEXT,
  area_mean_exposure REAL
);

CREATE TABLE outreach (
  n         INTEGER PRIMARY KEY,
  location  TEXT NOT NULL,
  audience  INTEGER NOT NULL,
  date      TEXT NOT NULL,
  source    TEXT NOT NULL
);

CREATE TABLE localities (
  name  TEXT PRIMARY KEY,
  lat   REAL NOT NULL,
  lon   REAL NOT NULL,
  kind  TEXT NOT NULL
);
"""

# Tables that hold operator-created state and tuning. Created if absent and
# never dropped, so a pipeline re-run cannot destroy an audit trail.
SCHEMA_OPERATOR = """
CREATE TABLE IF NOT EXISTS thresholds (
  key        TEXT PRIMARY KEY,
  value      REAL NOT NULL,
  label      TEXT,
  updated_at TEXT NOT NULL,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS recipient_groups (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  tier      TEXT NOT NULL,
  name      TEXT NOT NULL,
  channel   TEXT NOT NULL,
  target    TEXT,
  enabled   INTEGER NOT NULL DEFAULT 1,
  UNIQUE(tier, name)
);

CREATE TABLE IF NOT EXISTS reports (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id     TEXT UNIQUE NOT NULL,
  created_at    TEXT NOT NULL,
  kind          TEXT NOT NULL,
  locality      TEXT,
  lat           REAL NOT NULL,
  lon           REAL NOT NULL,
  cell_id       TEXT REFERENCES cells(cell_id),
  description   TEXT,
  photo_path    TEXT,
  reporter      TEXT,
  channel       TEXT NOT NULL DEFAULT 'web',
  status        TEXT NOT NULL DEFAULT 'unverified',
  verified_by   TEXT,
  verified_at   TEXT,
  reject_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
CREATE INDEX IF NOT EXISTS idx_reports_cell ON reports(cell_id);

CREATE TABLE IF NOT EXISTS alerts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id    TEXT UNIQUE NOT NULL,
  created_at   TEXT NOT NULL,
  tier         TEXT NOT NULL,
  cell_id      TEXT REFERENCES cells(cell_id),
  locality     TEXT,
  message      TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'draft',
  operator     TEXT,
  confirmed_at TEXT,
  reason       TEXT
);
CREATE INDEX IF NOT EXISTS idx_alerts_tier ON alerts(tier);

CREATE TABLE IF NOT EXISTS dispatch_log (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  alert_id      INTEGER REFERENCES alerts(id),
  dispatched_at TEXT NOT NULL,
  tier          TEXT NOT NULL,
  cell_id       TEXT,
  locality      TEXT,
  channel       TEXT NOT NULL,
  provider      TEXT NOT NULL,
  recipients    TEXT NOT NULL,
  operator      TEXT NOT NULL,
  status        TEXT NOT NULL,
  detail        TEXT,
  message       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_dispatch_time ON dispatch_log(dispatched_at DESC);

CREATE TABLE IF NOT EXISTS audit (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  actor      TEXT NOT NULL,
  action     TEXT NOT NULL,
  subject    TEXT,
  detail     TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_time ON audit(at DESC);

CREATE TABLE IF NOT EXISTS pipeline_runs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  ran_at        TEXT NOT NULL,
  cell_count    INTEGER NOT NULL,
  source        TEXT NOT NULL,
  validated     INTEGER NOT NULL,
  problems      TEXT
);
"""

DEFAULT_RECIPIENTS = [
    ("yellow", "Forest guard (beat)", "whatsapp", None),
    ("yellow", "Local response volunteer", "whatsapp", None),
    ("orange", "Ward residents WhatsApp group", "whatsapp", None),
    ("orange", "Primary Response Team", "whatsapp", None),
    ("orange", "Range Forest Officer", "sms", None),
    ("orange", "Non-smartphone households", "sms", None),
    ("red", "SGNP Rescue Team", "whatsapp", None),
    ("red", "Police control room", "sms", None),
    ("red", "Medical / ambulance", "sms", None),
    ("red", "District control room", "sms", None),
    ("red", "Range Forest Officer", "whatsapp", None),
]


def write_sqlite(
    cells: list[dict],
    cutoffs: derive.TierCutoffs,
    source: Path,
    problems: list[str],
    validated: bool,
    reset: bool,
) -> None:
    DB_OUT.parent.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")

    conn = sqlite3.connect(DB_OUT)
    try:
        # Foreign keys stay off for the rebuild: operator rows (reports,
        # alerts) reference cells.cell_id, so dropping and recreating `cells`
        # would trip the constraint even though every cell_id is about to be
        # re-inserted unchanged. Integrity is not skipped -- it is verified
        # explicitly with PRAGMA foreign_key_check before the commit, which
        # catches the case that actually matters: an ingest that drops a cell
        # an operator report points at.
        conn.execute("PRAGMA foreign_keys = OFF")
        conn.executescript(SCHEMA_OPERATOR)

        if reset:
            for table in OPERATOR_TABLES:
                conn.execute(f"DELETE FROM {table}")
            log(f"reset operator tables: {', '.join(OPERATOR_TABLES)}")

        # Source-derived tables are dropped and rebuilt every run, so the
        # pipeline is idempotent and the schema can change without a
        # migration. Operator tables above are left alone.
        for table in SOURCE_TABLES:
            conn.execute(f"DROP TABLE IF EXISTS {table}")
        conn.executescript(SCHEMA_SOURCE)

        conn.executemany(
            """INSERT INTO cells VALUES (
                 :cell_id, :row_index, :grid_col, :grid_row, :grid_ref,
                 :lon, :lat, :utm_easting, :utm_northing,
                 :pop, :people, :forest, :builtup, :slope,
                 :ndvi_loss, :ndvi_missing, :interface, :exposure,
                 :exposure_partial, :exposure_rank, :resistance,
                 :tier, :tier_label,
                 :trigger_habitat, :trigger_presence, :trigger_reports,
                 :nearest_locality, :nearest_locality_km,
                 :nearest_incident, :nearest_incident_place,
                 :nearest_incident_km, :geometry)""",
            [
                {
                    **{
                        k: cell[k]
                        for k in (
                            "cell_id", "row_index", "grid_col", "grid_row",
                            "grid_ref", "lon", "lat", "utm_easting",
                            "utm_northing", "pop", "people", "forest",
                            "builtup", "slope", "ndvi_loss", "interface",
                            "exposure", "exposure_rank", "resistance",
                            "tier", "tier_label", "trigger_habitat",
                            "trigger_presence", "trigger_reports",
                            "nearest_locality", "nearest_locality_km",
                            "nearest_incident", "nearest_incident_place",
                            "nearest_incident_km",
                        )
                    },
                    "ndvi_missing": int(cell["ndvi_missing"]),
                    "exposure_partial": int(cell["exposure_partial"]),
                    "geometry": json.dumps(
                        {"type": "Polygon", "coordinates": cell["rings"]},
                        separators=(",", ":"),
                    ),
                }
                for cell in cells
            ],
        )

        # Thresholds: seed only if absent, so operator tuning survives a
        # pipeline re-run.
        for key, value in derive.DEFAULT_THRESHOLDS.items():
            conn.execute(
                """INSERT INTO thresholds (key, value, label, updated_at,
                                           updated_by)
                   VALUES (?, ?, ?, ?, 'pipeline')
                   ON CONFLICT(key) DO NOTHING""",
                (key, value, key.replace("_", " "), now),
            )

        conn.executemany(
            """INSERT INTO layers (key, label, status, source, detail,
                                   blocker, last_sync)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            [
                (
                    l["key"], l["label"], l["status"], l["source"],
                    l.get("detail"), l.get("blocker"),
                    now if l["status"] == "live" else None,
                )
                for l in reference.LAYERS
            ],
        )

        # Locate each documented incident in the grid -- this is the
        # validation story on /timeline.
        for inc in reference.INCIDENTS:
            cell = containing_cell(cells, inc["lon"], inc["lat"])
            near, near_km = derive.nearest(
                inc["lon"],
                inc["lat"],
                [
                    {"lon": c["lon"], "lat": c["lat"], "cell": c}
                    for c in cells
                ],
            )
            near_cell = near["cell"] if near else None

            # The flagged-area question: what is the worst cell within a
            # leopard's nightly range of this documented event?
            area = [
                c
                for c in cells
                if c["exposure"] is not None
                and derive.haversine_km(inc["lon"], inc["lat"], c["lon"], c["lat"])
                <= INCIDENT_NEIGHBOURHOOD_KM
            ]
            area_max = max(area, key=lambda c: c["exposure"]) if area else None
            area_mean = (
                sum(c["exposure"] for c in area) / len(area) if area else None
            )
            conn.execute(
                """INSERT INTO incidents (
                     incident_id, date, date_label, place, lat, lon, kind,
                     summary, detail, source, cell_id, in_grid,
                     nearest_cell, nearest_cell_km, nearest_cell_tier,
                     nearest_cell_exposure, area_cells, area_max_exposure,
                     area_max_cell, area_max_tier, area_mean_exposure
                   ) VALUES (
                     :incident_id, :date, :date_label, :place, :lat, :lon,
                     :kind, :summary, :detail, :source, :cell_id, :in_grid,
                     :nearest_cell, :nearest_cell_km, :nearest_cell_tier,
                     :nearest_cell_exposure, :area_cells, :area_max_exposure,
                     :area_max_cell, :area_max_tier, :area_mean_exposure
                   )""",
                {
                    "incident_id": inc["incident_id"],
                    "date": inc["date"],
                    "date_label": inc["date_label"],
                    "place": inc["place"],
                    "lat": inc["lat"],
                    "lon": inc["lon"],
                    "kind": inc["kind"],
                    "summary": inc["summary"],
                    "detail": inc.get("detail"),
                    "source": inc["source"],
                    "cell_id": cell["cell_id"] if cell else None,
                    "in_grid": int(cell is not None),
                    "nearest_cell": (
                        near_cell["cell_id"] if near_cell else None
                    ),
                    "nearest_cell_km": (
                        None if near_km is None else round(near_km, 3)
                    ),
                    "nearest_cell_tier": (
                        near_cell["tier"] if near_cell else None
                    ),
                    "nearest_cell_exposure": (
                        near_cell["exposure"] if near_cell else None
                    ),
                    "area_cells": len(area),
                    "area_max_exposure": (
                        area_max["exposure"] if area_max else None
                    ),
                    "area_max_cell": area_max["cell_id"] if area_max else None,
                    "area_max_tier": area_max["tier"] if area_max else None,
                    "area_mean_exposure": (
                        None if area_mean is None else round(area_mean, 3)
                    ),
                },
            )

        conn.executemany(
            "INSERT INTO localities VALUES (?,?,?,?)",
            [(l["name"], l["lat"], l["lon"], l["kind"])
             for l in reference.LOCALITIES],
        )

        conn.executemany(
            "INSERT INTO outreach VALUES (?,?,?,?,?)",
            [
                (s["n"], s["location"], s["audience"], s["date"],
                 reference.OUTREACH_SOURCE)
                for s in reference.OUTREACH_SESSIONS
            ],
        )

        conn.executemany(
            """INSERT INTO recipient_groups (tier, name, channel, target)
               VALUES (?,?,?,?)
               ON CONFLICT(tier, name) DO NOTHING""",
            DEFAULT_RECIPIENTS,
        )

        conn.execute(
            """INSERT INTO pipeline_runs (ran_at, cell_count, source,
                                          validated, problems)
               VALUES (?,?,?,?,?)""",
            (
                now, len(cells), str(source), int(validated),
                json.dumps(problems) if problems else None,
            ),
        )
        conn.execute(
            """INSERT INTO audit (at, actor, action, subject, detail)
               VALUES (?,?,?,?,?)""",
            (
                now, "pipeline", "ingest",
                f"{len(cells)} cells",
                f"source={source}",
            ),
        )

        # Verify referential integrity now that everything is in place.
        violations = conn.execute("PRAGMA foreign_key_check").fetchall()
        if violations:
            orphans = ", ".join(
                f"{row[0]} -> {row[2]}" for row in violations[:5]
            )
            raise IngestError(
                f"{len(violations)} foreign key violation(s) after rebuild "
                f"({orphans}). An operator row references a cell this ingest "
                "did not produce; the database was left unchanged."
            )

        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    size_kb = DB_OUT.stat().st_size // 1024
    log(f"wrote {DB_OUT.relative_to(ROOT)} ({size_kb} KB)")


def containing_cell(
    cells: list[dict], lon: float, lat: float
) -> dict | None:
    """
    The cell whose polygon contains this point, by ray casting on the outer
    ring. Returns None when the point falls outside the grid, which is a real
    outcome: Gorai-Uttan lies west of the grid's western edge.
    """
    for cell in cells:
        ring = cell["rings"][0]
        if _point_in_ring(lon, lat, ring):
            return cell
    return None


def _point_in_ring(x: float, y: float, ring: list[list[float]]) -> bool:
    inside = False
    n = len(ring) - 1
    for i in range(n):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        if (y1 > y) != (y2 > y):
            if y2 != y1:
                xi = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
                if x < xi:
                    inside = not inside
    return inside


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------


def run(
    source: Path,
    do_validate: bool,
    reset: bool,
    stem: str = SPINE_STEM,
    baseline_name: str | None = None,
    run_model: bool = True,
) -> int:
    _use_utf8_console()
    print("Aarnya pipeline")
    print(f"  source: {source}")
    print(f"  spine:  {stem}")

    projection.selftest()
    log("projection selftest: OK (EPSG:32643 -> EPSG:4326)")

    polygons, rows = load_spine(source, stem)
    cells = build_cells(polygons, rows)
    cutoffs = assign_tiers(cells)
    log(f"reprojected {len(cells)} cells to {TARGET_CRS}")

    # Structural checks always apply, whatever the extent.
    problems = validate_structure(cells)

    # Baseline checks apply only to a known spine. Dropping in a
    # wider-buffer export needs no code change: it simply has no baseline,
    # the structural checks still run, and the observed figures are printed
    # so they can be adopted.
    if baseline_name is None:
        baseline_name = stem if stem in BASELINES else "none"
    baseline = None if baseline_name == "none" else BASELINES.get(baseline_name)
    if baseline_name != "none" and baseline is None:
        raise IngestError(
            f"unknown baseline {baseline_name!r}; known baselines: "
            f"{', '.join(BASELINES)} (or 'none')"
        )
    if baseline is not None:
        problems += validate_baseline(cells, baseline)

    write_geojson(cells, cutoffs)
    write_meta(cells, cutoffs, baseline_name, baseline)
    write_reference(cells)

    # The driver model runs AFTER the GeoJSON is written, because it reads
    # that file and writes fitted_loss / driver_risk back into it. Running it
    # earlier would have the ingest overwrite its own output.
    if run_model:
        log("fitting the habitat-loss driver model")
        try:
            bundle = model.run(verbose=True)
        except Exception as exc:  # noqa: BLE001 - the ingest must still finish
            problems.append(f"driver model did not run: {exc}")
            log(f"driver model FAILED: {exc}")
        else:
            model_problems = validate_forecast(bundle)
            problems += model_problems
            if model_problems:
                for p in model_problems:
                    log(f"forecast baseline: {p}")
            else:
                log("forecast baseline: OK (10 figures, 5 driver signs)")
    else:
        log("driver model skipped (--skip-model)")

    # Connectivity runs after the GeoJSON is written, for the same reason the
    # driver model does: it reads that file and writes corridor_rank back into
    # it. It is cheap, so it has no skip flag.
    log("routing modelled connectivity between the forest blocks")
    try:
        corridors.run(verbose=True)
    except Exception as exc:  # noqa: BLE001 - the ingest must still finish
        problems.append(f"connectivity did not run: {exc}")
        log(f"connectivity FAILED: {exc}")

    write_sqlite(
        cells, cutoffs, source, problems, not problems, reset
    )

    # ---- report ----
    ndvi = field_stats(cells, "ndvi_loss")
    counts = tier_counts(cells)
    bbox = bbox_of(cells)
    print()
    print("  -- RESULT ---------------------------------------------")
    print(f"  cells loaded          {len(cells)}")
    print(
        f"  ndvi_loss min/max     {ndvi['min']:.6f} / {ndvi['max']:.6f}"
    )
    print(
        f"  ndvi_loss mean        {ndvi['mean']:.6f}   "
        f"(null in {ndvi['nulls']} cells)"
    )
    print(
        f"  total population      "
        f"{sum(c['people'] for c in cells if c['people'] is not None):,.0f}"
    )
    cbbox = centroid_bbox_of(cells)
    print(
        f"  bbox, polygons        lon {bbox[0]:.5f}..{bbox[2]:.5f}  "
        f"lat {bbox[1]:.5f}..{bbox[3]:.5f}"
    )
    expect_note = ""
    if baseline is not None:
        b = baseline["centroid_bbox"]
        expect_note = (
            f"   (baseline: {b[0]:.5f}..{b[2]:.5f} / {b[1]:.5f}..{b[3]:.5f})"
        )
    print(
        f"  bbox, centroids       lon {cbbox[0]:.5f}..{cbbox[2]:.5f}  "
        f"lat {cbbox[1]:.5f}..{cbbox[3]:.5f}{expect_note}"
    )
    print(
        f"  tier cut-offs         red>={cutoffs.red:.2f} "
        f"orange>={cutoffs.orange:.2f} yellow>={cutoffs.yellow:.2f}"
    )
    print(
        f"  tiers                 red {counts['red']} | "
        f"orange {counts['orange']} | yellow {counts['yellow']} | "
        f"green {counts['green']}"
    )
    print(
        f"  habitat trigger       "
        f"{sum(1 for c in cells if c['trigger_habitat'] is True)} cells "
        f"fire (ndvi_loss >= "
        f"{derive.DEFAULT_THRESHOLDS['habitat_ndvi_loss']})"
    )
    print("  -------------------------------------------------------")
    print()

    for name in ("forest", "builtup", "pop", "people", "slope"):
        s = field_stats(cells, name)
        print(
            f"  {name:<10} min {s['min']:>12.5f}  max {s['max']:>12.5f}  "
            f"mean {s['mean']:>12.5f}  nulls {s['nulls']}"
        )
    print()

    if problems:
        print("  VALIDATION FAILED:")
        for p in problems:
            print(f"    ! {p}")
        return 1 if do_validate else 0

    if baseline is None:
        print(
            f"  validation: structural checks pass. No baseline for spine "
            f"'{stem}', so the section 0c value checks were skipped -- adopt "
            "the figures above as a new entry in BASELINES to enforce them."
        )
    else:
        print(
            f"  validation: structural checks pass and all baseline "
            f"'{baseline_name}' invariants hold."
        )
    print(f"  grid extent: {reference.GRID_EXTENT_LIMITATION}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Ingest the Aarnya register spine."
    )
    parser.add_argument(
        "--source", type=Path, default=DEFAULT_SOURCE,
        help="folder holding NETRA_register_spine.shp/.dbf",
    )
    parser.add_argument(
        "--validate", action="store_true",
        help="exit non-zero if any section 0c invariant fails",
    )
    parser.add_argument(
        "--reset", action="store_true",
        help="also clear operator tables (reports, alerts, dispatch, audit)",
    )
    parser.add_argument(
        "--source-stem", default=SPINE_STEM, dest="stem",
        help=(
            "basename of the .shp/.dbf pair to ingest. A wider-buffer "
            f"export drops in here with no code change (default: {SPINE_STEM})"
        ),
    )
    parser.add_argument(
        "--baseline", default=None,
        help=(
            "which verified baseline to check against: "
            f"{', '.join(BASELINES)}, or 'none' for structural checks only. "
            "Defaults to the baseline matching --source-stem, or 'none'."
        ),
    )
    parser.add_argument(
        "--skip-model", action="store_true",
        help=(
            "do not refit the habitat-loss driver model. The model takes a "
            "couple of minutes; skip it when only the register changed. Note "
            "that cells.geojson is rewritten by the ingest, so skipping leaves "
            "fitted_loss and driver_risk absent until the model is run again."
        ),
    )
    args = parser.parse_args(argv)
    try:
        return run(
            args.source,
            args.validate,
            args.reset,
            args.stem,
            args.baseline,
            run_model=not args.skip_model,
        )
    except (IngestError, projection.ProjectionError) as exc:
        print(f"\n  PIPELINE FAILED: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
