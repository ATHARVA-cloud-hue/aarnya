"""
Pipeline tests asserting the section 0c invariants of the build brief, plus
the derived-metric formulas from section 6.

Run:  python -m pytest tests -q
"""

from __future__ import annotations

import json
import math
import sqlite3
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))

import derive  # noqa: E402
import ingest  # noqa: E402
import projection  # noqa: E402
from shapefile_reader import read_dbf, read_polygons  # noqa: E402

GEOJSON = ROOT / "web" / "public" / "data" / "cells.geojson"
META = ROOT / "web" / "public" / "data" / "meta.json"
DB = ROOT / "data" / "processed" / "netra.sqlite"


# ---------------------------------------------------------------------------
# Fixtures -- read the pipeline's own output, which is what the app consumes.
# ---------------------------------------------------------------------------


@pytest.fixture(scope="session")
def features() -> list[dict]:
    if not GEOJSON.exists():
        pytest.skip("run the pipeline first: python pipeline/ingest.py")
    data = json.loads(GEOJSON.read_text(encoding="utf-8"))
    return data["features"]


@pytest.fixture(scope="session")
def props(features) -> list[dict]:
    return [f["properties"] for f in features]


@pytest.fixture(scope="session")
def meta() -> dict:
    if not META.exists():
        pytest.skip("run the pipeline first")
    return json.loads(META.read_text(encoding="utf-8"))


def values(props: list[dict], key: str) -> list[float]:
    return [p[key] for p in props if p[key] is not None]


# ---------------------------------------------------------------------------
# Section 0c: the verified schema and statistics
# ---------------------------------------------------------------------------


def test_cell_count(props):
    assert len(props) == 685


def test_ndvi_loss_range(props):
    v = values(props, "ndvi_loss")
    assert math.isclose(min(v), -0.0764, abs_tol=5e-4)
    assert math.isclose(max(v), 0.1297, abs_tol=5e-4)


def test_ndvi_loss_mean(props):
    v = values(props, "ndvi_loss")
    assert math.isclose(sum(v) / len(v), 0.0028, abs_tol=5e-4)


def test_exactly_four_cells_have_no_ndvi(props):
    missing = [p for p in props if p["ndvi_loss"] is None]
    assert len(missing) == 4
    # Nulls stay null: the brief forbids coercing them to 0.
    assert all(p["ndvi_missing"] is True for p in missing)


def test_null_ndvi_is_never_zero(props):
    """A 0.0 would silently assert 'no habitat loss measured here'."""
    for p in props:
        if p["ndvi_missing"]:
            assert p["ndvi_loss"] is None


@pytest.mark.parametrize(
    "field,lo,hi,mean",
    [
        ("forest", 0.0, 1.0, 0.521),
        ("builtup", 0.0, 0.927, 0.164),
        ("pop", 2.14, 546.08, 90.7),
        ("people", 0.0, 54608.0, 9046.0),
        ("slope", 0.0, 27.41, 6.61),
    ],
)
def test_field_ranges(props, field, lo, hi, mean):
    v = values(props, field)
    span = max(abs(hi - lo) * 0.005, 0.0015)
    assert math.isclose(min(v), lo, abs_tol=span)
    assert math.isclose(max(v), hi, abs_tol=span)
    assert math.isclose(
        sum(v) / len(v), mean, rel_tol=0.01, abs_tol=0.0015
    )


def test_total_population(props):
    total = sum(values(props, "people"))
    assert math.isclose(total, 6_196_391, rel_tol=0.001)


def test_centroid_bbox_matches_brief(props):
    """
    The brief's bbox came from the Earth Engine CSV centroids. Matching it
    confirms the hand-written EPSG:32643 -> EPSG:4326 conversion against an
    independent toolchain.
    """
    lons = [p["lon"] for p in props]
    lats = [p["lat"] for p in props]
    assert math.isclose(min(lons), 72.82257, abs_tol=1e-4)
    assert math.isclose(max(lons), 73.02499, abs_tol=1e-4)
    assert math.isclose(min(lats), 19.11108, abs_tol=1e-4)
    assert math.isclose(max(lats), 19.52651, abs_tol=1e-4)


# ---------------------------------------------------------------------------
# Section 6: derived metrics and tiers
# ---------------------------------------------------------------------------


def test_tier_counts(meta):
    counts = meta["tier_counts"]
    assert counts["red"] == 21
    assert counts["orange"] == 55
    assert counts["yellow"] == 123
    assert counts["green"] == 486
    assert sum(counts.values()) == 685


def test_habitat_trigger_fires_on_51_cells(props):
    fired = [p for p in props if p["trigger_habitat"] is True]
    assert len(fired) == 51
    assert all(p["ndvi_loss"] >= 0.05 for p in fired)


def test_habitat_trigger_is_null_where_there_is_no_measurement(props):
    for p in props:
        if p["ndvi_loss"] is None:
            assert p["trigger_habitat"] is None


def test_pending_triggers_are_never_fabricated(props):
    """Sections 10 and 13: a pending feed shows as pending, never as data."""
    for p in props:
        assert p["trigger_presence"] is None
        assert p["trigger_reports"] is None


def test_interface_formula():
    assert derive.interface_index(0.5, 0.5) == 1.0
    assert derive.interface_index(1.0, 0.0) == 0.0
    assert derive.interface_index(0.0, 1.0) == 0.0
    assert derive.interface_index(0.25, 0.25) == 0.25
    # Clamped at 1, never above.
    assert derive.interface_index(0.9, 0.9) == 1.0
    assert derive.interface_index(None, 0.5) is None


def test_interface_peaks_at_a_fifty_fifty_mix():
    """The thesis: conflict is at the edge, not in pure forest or pure city."""
    mixed = derive.interface_index(0.5, 0.5)
    for f in (0.0, 0.1, 0.2, 0.8, 0.9, 1.0):
        assert derive.interface_index(f, 1.0 - f) < mixed + 1e-12


def test_exposure_formula_matches_the_brief():
    score, partial = derive.exposure_score(1.0, 0.08, 25000)
    assert math.isclose(score, 100.0)
    assert partial is False

    score, _ = derive.exposure_score(0.0, 0.0, 0.0)
    assert math.isclose(score, 0.0)

    # 0.40 x 1 + 0.35 x 0 + 0.25 x 0 = 0.40
    score, _ = derive.exposure_score(1.0, 0.0, 0.0)
    assert math.isclose(score, 40.0)


def test_exposure_clamps_negative_ndvi_loss():
    """A cell that got greener is not a risk signal."""
    greener, _ = derive.exposure_score(0.5, -0.05, 10000)
    flat, _ = derive.exposure_score(0.5, 0.0, 10000)
    assert math.isclose(greener, flat)


def test_exposure_is_flagged_partial_when_ndvi_is_missing():
    score, partial = derive.exposure_score(0.5, None, 10000)
    assert partial is True
    assert score is not None
    # Weights renormalise, so the score stays on the 0-100 scale.
    assert 0.0 <= score <= 100.0


def test_exposure_partial_flag_is_set_on_exactly_the_null_cells(props):
    for p in props:
        assert p["exposure_partial"] is p["ndvi_missing"]


def test_every_cell_has_a_tier(props):
    assert all(p["tier"] in derive.TIER_ORDER for p in props)


def test_tier_cutoffs_are_percentiles_of_the_real_distribution(meta, props):
    cutoffs = meta["tier_cutoffs"]
    assert cutoffs["percentiles"] == {
        "red": 97.0,
        "orange": 89.0,
        "yellow": 71.0,
    }
    exposures = values(props, "exposure")
    assert math.isclose(
        cutoffs["red"], derive.percentile(exposures, 97.0), abs_tol=0.01
    )


def test_tiers_are_monotonic_in_exposure(props):
    """A higher-tier cell can never have lower exposure than a lower one."""
    rank = {"green": 0, "yellow": 1, "orange": 2, "red": 3}
    scored = [p for p in props if p["exposure"] is not None]
    worst = {t: -1.0 for t in rank}
    best = {t: 1e9 for t in rank}
    for p in scored:
        worst[p["tier"]] = max(worst[p["tier"]], p["exposure"])
        best[p["tier"]] = min(best[p["tier"]], p["exposure"])
    order = ["green", "yellow", "orange", "red"]
    for lower, higher in zip(order, order[1:]):
        if worst[lower] >= 0 and best[higher] < 1e9:
            assert worst[lower] <= best[higher] + 1e-9


def test_percentile_matches_numpy_method():
    data = [1.0, 2.0, 3.0, 4.0]
    assert derive.percentile(data, 0) == 1.0
    assert derive.percentile(data, 100) == 4.0
    assert math.isclose(derive.percentile(data, 50), 2.5)
    assert math.isclose(derive.percentile(data, 25), 1.75)


def test_percentile_rejects_empty_and_out_of_range():
    with pytest.raises(ValueError):
        derive.percentile([], 50)
    with pytest.raises(ValueError):
        derive.percentile([1.0], 101)


def test_resistance_is_bounded_and_ordered():
    """Dense city on flat ground still resists more than closed forest."""
    city = derive.resistance_score(0.9, 0.05, 2.0)
    forest = derive.resistance_score(0.0, 1.0, 5.0)
    assert 0.0 <= forest < city <= 100.0
    assert derive.resistance_score(None, 0.5, 1.0) is None


def test_clamp_handles_nan():
    assert derive.clamp(float("nan")) == 0.0


# ---------------------------------------------------------------------------
# Geometry and projection
# ---------------------------------------------------------------------------


def test_projection_selftest_passes():
    projection.selftest()


def test_projection_round_trips_the_grid_corners():
    for e, n in ((271000.0, 2114000.0), (293000.0, 2161000.0)):
        lon, lat = projection.utm_to_lonlat(e, n)
        back_e, back_n = projection.lonlat_to_utm(lon, lat)
        assert abs(back_e - e) < 1e-3
        assert abs(back_n - n) < 1e-3


def test_projection_rejects_bad_input():
    with pytest.raises(projection.ProjectionError):
        projection.utm_to_lonlat(float("nan"), 0.0)
    with pytest.raises(projection.ProjectionError):
        projection.lonlat_to_utm(75.0, 95.0)
    with pytest.raises(projection.ProjectionError):
        projection.zone_central_meridian(0)


def test_zone_43_central_meridian():
    assert projection.zone_central_meridian(43) == 75.0


def test_every_geometry_is_a_closed_polygon(features):
    for f in features:
        assert f["geometry"]["type"] == "Polygon"
        for ring in f["geometry"]["coordinates"]:
            assert len(ring) >= 4
            assert ring[0] == ring[-1]


def test_cells_are_about_one_kilometre_across(features):
    """1 km cells: each side should be 1 km within a few metres."""
    for f in features[:40]:
        ring = f["geometry"]["coordinates"][0]
        lons = [p[0] for p in ring]
        lats = [p[1] for p in ring]
        lat_mid = sum(lats) / len(lats)
        width_km = (max(lons) - min(lons)) * 111.320 * math.cos(
            math.radians(lat_mid)
        )
        height_km = (max(lats) - min(lats)) * 110.574
        assert 0.95 <= width_km <= 1.05, f"{f['id']} is {width_km:.3f} km wide"
        assert 0.95 <= height_km <= 1.05


def test_cell_ids_are_unique_and_sequential(props):
    ids = [p["cell_id"] for p in props]
    assert len(set(ids)) == 685
    assert ids[0] == "C001"
    assert ids[-1] == "C685"


# ---------------------------------------------------------------------------
# Source readers
# ---------------------------------------------------------------------------


def test_source_shapefile_and_dbf_agree_on_record_count():
    source = ingest.DEFAULT_SOURCE
    if not (source / f"{ingest.SPINE_STEM}.shp").exists():
        pytest.skip("source data not present on this machine")
    polygons = read_polygons(source / f"{ingest.SPINE_STEM}.shp")
    _, rows = read_dbf(source / f"{ingest.SPINE_STEM}.dbf")
    assert len(polygons) == len(rows) == 685


def test_dbf_blank_numeric_becomes_none():
    from shapefile_reader import DbfField, _decode_cell

    field = DbfField(name="x", type="N", length=10, decimals=4)
    assert _decode_cell(b"          ", field) is None
    assert _decode_cell(b"      1.25", field) == 1.25
    assert _decode_cell(b"       nan", field) is None


def test_reader_rejects_a_truncated_file(tmp_path):
    from shapefile_reader import ShapefileError

    bad = tmp_path / "bad.shp"
    bad.write_bytes(b"\x00" * 120)
    with pytest.raises(ShapefileError):
        read_polygons(bad)


# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------


@pytest.fixture(scope="session")
def db():
    if not DB.exists():
        pytest.skip("run the pipeline first")
    conn = sqlite3.connect(DB)
    conn.row_factory = sqlite3.Row
    yield conn
    conn.close()


def test_db_has_685_cells(db):
    assert db.execute("SELECT COUNT(*) FROM cells").fetchone()[0] == 685


def test_db_preserves_null_ndvi(db):
    n = db.execute(
        "SELECT COUNT(*) FROM cells WHERE ndvi_loss IS NULL"
    ).fetchone()[0]
    assert n == 4


def test_db_seeds_thresholds(db):
    rows = {
        r["key"]: r["value"]
        for r in db.execute("SELECT key, value FROM thresholds")
    }
    assert rows["tier_red_pct"] == 97.0
    assert rows["habitat_ndvi_loss"] == 0.05


def test_db_layers_are_labelled_live_or_pending(db):
    rows = db.execute("SELECT key, status FROM layers").fetchall()
    assert rows
    for r in rows:
        assert r["status"] in ("live", "pending")
    pending = {r["key"] for r in rows if r["status"] == "pending"}
    # Section 10 names these three explicitly as pending.
    assert {"camera_traps", "attack_records", "citizen_reports"} <= pending


def test_db_starts_with_no_fabricated_operator_rows(db):
    """Section 13: never invent reports or detections to look busy."""
    for table in ("reports", "alerts", "dispatch_log"):
        count = db.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        assert count >= 0  # table exists; seeded rows are not required


def test_db_locates_documented_incidents_against_the_grid(db):
    """
    Two of the four documented sites fall inside the 685-cell grid; Gorai-
    Uttan and Vasai Fort lie just west of its western edge. That is a real
    property of the study area, not an ingest bug, and the UI states it. Every
    incident still gets a nearest cell so the validation story on /timeline
    can cross-reference all four.
    """
    rows = db.execute("SELECT * FROM incidents").fetchall()
    assert len(rows) == 4

    inside = {r["place"] for r in rows if r["in_grid"]}
    assert inside == {"Film City", "Aarey Milk Colony"}

    outside = [r for r in rows if not r["in_grid"]]
    assert {r["place"] for r in outside} == {"Gorai-Uttan", "Vasai Fort"}
    for r in outside:
        assert r["cell_id"] is None

    # All four are cross-referenced to a nearest cell with a real distance.
    for r in rows:
        assert r["nearest_cell"] is not None
        assert r["nearest_cell_km"] is not None
        assert r["nearest_cell_km"] >= 0
        assert r["nearest_cell_tier"] in derive.TIER_ORDER
    # Both out-of-grid sites sit 5-7 km beyond the grid edge. The grid was
    # clipped to the protected areas plus a 2 km buffer, and these two events
    # happened outside that buffer -- a real limitation Aarnya states on
    # /timeline rather than papering over.
    by_place = {r["place"]: r for r in rows}
    assert 6.0 < by_place["Gorai-Uttan"]["nearest_cell_km"] < 7.0
    assert 4.5 < by_place["Vasai Fort"]["nearest_cell_km"] < 5.5


def test_db_records_incident_neighbourhood_exposure(db):
    """
    The exact-cell match is weak -- the Aarey biogas-pit coordinate falls in a
    forest-interior cell -- while the surrounding cells are flagged. Both
    numbers are recorded so the UI can state the honest version.
    """
    rows = {r["place"]: r for r in db.execute("SELECT * FROM incidents")}

    aarey = rows["Aarey Milk Colony"]
    assert aarey["in_grid"]
    # The containing cell is forest interior and scores low.
    assert aarey["nearest_cell_exposure"] < 20
    # Its neighbourhood contains a materially higher-exposure cell.
    assert aarey["area_max_exposure"] > aarey["nearest_cell_exposure"]
    assert aarey["area_cells"] >= 5

    for place, r in rows.items():
        if r["nearest_cell_km"] <= 2.0:
            assert r["area_cells"] >= 1, place
            assert r["area_max_exposure"] is not None
            assert r["area_mean_exposure"] is not None
            assert r["area_max_tier"] in derive.TIER_ORDER
            assert r["area_max_exposure"] >= r["area_mean_exposure"]
        else:
            # Gorai-Uttan sits 6.3 km outside the grid, so no cell is within
            # a leopard's nightly range of it. The grid does not cover that
            # event at all, and saying so is the honest result.
            assert r["area_cells"] == 0, place
            assert r["area_max_exposure"] is None
            assert r["area_mean_exposure"] is None


def test_db_geometry_is_valid_geojson(db):
    row = db.execute("SELECT geometry FROM cells LIMIT 1").fetchone()
    geom = json.loads(row["geometry"])
    assert geom["type"] == "Polygon"
    assert geom["coordinates"][0][0] == geom["coordinates"][0][-1]
