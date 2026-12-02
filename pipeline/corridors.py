"""
Aarnya -- modelled connectivity between SGNP and Tungareshwar.

WHAT THIS IS
------------
A least-cost path across the movement-resistance surface, computed on the
1 km grid. Resistance comes from three measured columns and nothing else::

    resistance = 100 x (0.45 x builtup
                      + 0.35 x (1 - forest)
                      + 0.20 x clamp(slope / 25))

Built-up land is weighted highest because it is the hardest barrier for a
leopard to cross; absent tree cover is next; steep ground is a real but milder
cost.

WHAT THIS IS NOT
----------------
It is **not a confirmed leopard corridor**. No collar track, camera sequence
or field survey has been used to produce it, and none has been used to check
it. What the output supports is exactly one claim:

    "These cells are modelled as the lowest-resistance route between the two
     protected areas."

It does not support "leopards use this route". The two statements look alike
and are not, and every label this module emits says which one it is.

A real connectivity product would be a circuit-theory surface (Circuitscape,
Omniscape) validated against movement data. Aarnya renders the resistance
surface and the pinch points it implies, and says so.

WHAT IS MISSING, AND IT MATTERS
-------------------------------
The National Highway 48 corridor and the Western Railway line both run through
the gap between the two parks. They are documented, severe barriers to
movement and they are NOT in this surface, because the OSM extract that
carries them has not been joined to the grid. The modelled route therefore
runs more freely than the real landscape allows, and the UI states this beside
the output rather than under it.
"""

from __future__ import annotations

import heapq
import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
GEOJSON_PATH = ROOT / "web" / "public" / "data" / "cells.geojson"
CORRIDOR_PATH = ROOT / "web" / "public" / "data" / "corridors.json"

#: Minimum tree-cover share for a cell to count as forest block interior.
#:
#: The endpoints of the route are derived from the DATA, not from a hand-drawn
#: bounding box. Boxes for the two parks overlap in latitude -- Tungareshwar
#: begins before SGNP's box ends -- so routing between boxes produced a path
#: of length zero. Taking the two largest contiguous blocks of substantial
#: canopy instead finds the same two forests without anyone drawing them, and
#: keeps working if the grid is replaced with a wider-buffer export.
FOREST_BLOCK_MIN = 0.80

#: A block smaller than this is a woodlot, not a protected area.
MIN_BLOCK_CELLS = 15

#: Thresholds reported alongside the result. The two parks resolve as separate
#: blocks only at 80% canopy: at 60% and 70% they are ONE connected block in
#: the WorldCover data. That is a finding, not a tuning artefact -- the land
#: between them still carries tree cover, and what severs it is linear
#: infrastructure a 1 km grid cannot resolve.
SENSITIVITY_THRESHOLDS = (0.60, 0.70, 0.80)

KM_PER_DEGREE = 111.0

#: Eight-neighbour connectivity: a leopard is not constrained to the axes of
#: our grid, so diagonal steps are allowed and cost their true length. 1.45 km
#: admits the diagonal (1.414 km) and excludes the next ring out, so the graph
#: is the grid's own adjacency and nothing further.
NEIGHBOUR_RADIUS_KM = 1.45

#: Cells at or below this resistance percentile are reported as the
#: low-resistance population the route is drawn from.
LOW_RESISTANCE_PCT = 25.0

#: Documented infrastructure in the gap, absent from the resistance surface.
#: Stated, never silently modelled.
MISSING_BARRIERS: list[dict[str, str]] = [
    {
        "name": "National Highway 48 (Mumbai–Ahmedabad)",
        "effect": (
            "Eight to ten lanes with a median barrier, running north-south "
            "directly through the gap. Crossings are at-grade and lethal."
        ),
        "status": "pending",
        "source": "Geofabrik OSM extract (downloaded, not yet joined to the grid)",
    },
    {
        "name": "Western Railway, Mumbai–Vasai section",
        "effect": (
            "Electrified multi-track line parallel to the highway, with "
            "boundary walling along much of its length."
        ),
        "status": "pending",
        "source": "Geofabrik OSM extract (downloaded, not yet joined to the grid)",
    },
]


class CorridorError(RuntimeError):
    pass


@dataclass
class Cell:
    cell_id: str
    lat: float
    lon: float
    resistance: float | None
    x_km: float
    y_km: float


def _forest_blocks(
    cells: list["Cell"],
    forest: list[float | None],
    adjacency: dict[int, list[tuple[int, float]]],
) -> list[list[int]]:
    """
    Contiguous blocks of substantial canopy, largest first.

    A flood fill over the neighbour graph, restricted to cells at or above
    `FOREST_BLOCK_MIN`. The two largest blocks in this landscape are SGNP and
    Tungareshwar; the function does not assume that, it reports what it finds
    and the caller checks the sizes.
    """
    return _forest_blocks_at(cells, forest, adjacency, FOREST_BLOCK_MIN)


def _forest_blocks_at(
    cells: list["Cell"],
    forest: list[float | None],
    adjacency: dict[int, list[tuple[int, float]]],
    threshold: float,
) -> list[list[int]]:
    """Flood fill at an explicit canopy threshold."""
    qualifies = [
        i for i, f in enumerate(forest) if f is not None and f >= threshold
    ]
    members = set(qualifies)
    seen: set[int] = set()
    blocks: list[list[int]] = []

    for start in qualifies:
        if start in seen:
            continue
        stack = [start]
        seen.add(start)
        block = []
        while stack:
            node = stack.pop()
            block.append(node)
            for other, _ in adjacency[node]:
                if other in members and other not in seen:
                    seen.add(other)
                    stack.append(other)
        blocks.append(block)

    blocks.sort(key=len, reverse=True)
    return [b for b in blocks if len(b) >= MIN_BLOCK_CELLS]


def _load(cells: list[dict[str, Any]]) -> list[Cell]:
    if not cells:
        raise CorridorError("no cells to route across")
    mean_lat = sum(c["lat"] for c in cells) / len(cells)
    scale = math.cos(math.radians(mean_lat))
    return [
        Cell(
            cell_id=c["cell_id"],
            lat=c["lat"],
            lon=c["lon"],
            resistance=c.get("resistance"),
            x_km=c["lon"] * scale * KM_PER_DEGREE,
            y_km=c["lat"] * KM_PER_DEGREE,
        )
        for c in cells
    ]


def _neighbours(cells: list[Cell]) -> dict[int, list[tuple[int, float]]]:
    """
    Adjacency with true step lengths.

    O(n^2) over 685 cells is 470k distance computations, which is nothing, and
    it avoids depending on a spatial index that would need another library.
    """
    out: dict[int, list[tuple[int, float]]] = {i: [] for i in range(len(cells))}
    for i, a in enumerate(cells):
        for j in range(i + 1, len(cells)):
            b = cells[j]
            d = math.hypot(a.x_km - b.x_km, a.y_km - b.y_km)
            if d <= NEIGHBOUR_RADIUS_KM:
                out[i].append((j, d))
                out[j].append((i, d))
    return out


def _least_cost_path(
    cells: list[Cell],
    adjacency: dict[int, list[tuple[int, float]]],
    sources: list[int],
    targets: set[int],
) -> tuple[list[int], float]:
    """
    Dijkstra from the whole source park to the whole target park.

    Step cost is the mean resistance of the two cells multiplied by the step
    length, so a diagonal move across hostile ground costs more than an axial
    one -- the same idea as a cost-distance raster, on an irregular graph.

    A cell with no resistance value (no forest or built-up measurement) is
    impassable rather than free: an unmeasured cell must not become the
    cheapest way through.
    """
    INF = float("inf")
    dist = [INF] * len(cells)
    prev: list[int | None] = [None] * len(cells)

    heap: list[tuple[float, int]] = []
    for s in sources:
        if cells[s].resistance is None:
            continue
        dist[s] = 0.0
        heap.append((0.0, s))
    heapq.heapify(heap)
    if not heap:
        raise CorridorError("no passable cell inside the source protected area")

    settled: set[int] = set()
    while heap:
        cost, node = heapq.heappop(heap)
        if node in settled:
            continue
        settled.add(node)
        if node in targets:
            path: list[int] = []
            cursor: int | None = node
            while cursor is not None:
                path.append(cursor)
                cursor = prev[cursor]
            path.reverse()
            return path, cost
        for other, step in adjacency[node]:
            r_a = cells[node].resistance
            r_b = cells[other].resistance
            if r_a is None or r_b is None:
                continue  # unmeasured ground is not a free shortcut
            weight = ((r_a + r_b) / 2.0) * step
            nxt = cost + weight
            if nxt < dist[other]:
                dist[other] = nxt
                prev[other] = node
                heapq.heappush(heap, (nxt, other))

    raise CorridorError("no route exists between the two protected areas")


def _percentile(values: list[float], pct: float) -> float:
    ordered = sorted(values)
    if not ordered:
        raise CorridorError("percentile of an empty sequence")
    if len(ordered) == 1:
        return ordered[0]
    rank = (pct / 100.0) * (len(ordered) - 1)
    low, high = math.floor(rank), math.ceil(rank)
    if low == high:
        return ordered[int(rank)]
    return ordered[low] + (ordered[high] - ordered[low]) * (rank - low)


def run_corridors(cells: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute the modelled route and the gap cells, and summarise both."""
    loaded = _load(cells)
    by_id = {c["cell_id"]: c for c in cells}
    adjacency = _neighbours(loaded)

    forest = [by_id[c.cell_id].get("forest") for c in loaded]
    blocks = _forest_blocks(loaded, forest, adjacency)
    if len(blocks) < 2:
        raise CorridorError(
            f"found {len(blocks)} forest block(s) at >= {FOREST_BLOCK_MIN} "
            "tree cover; need two to route between"
        )

    # The two largest blocks, ordered south to north so the southern one is
    # always the source and the labelling is stable across runs.
    sensitivity = []
    for threshold in SENSITIVITY_THRESHOLDS:
        found = _forest_blocks_at(loaded, forest, adjacency, threshold)
        sensitivity.append(
            {
                "threshold": threshold,
                "blocks": len(found),
                "sizes": [len(b) for b in found[:3]],
                "separated": len(found) >= 2,
            }
        )

    first, second = blocks[0], blocks[1]
    mean_lat = lambda b: sum(loaded[i].lat for i in b) / len(b)  # noqa: E731
    if mean_lat(first) > mean_lat(second):
        first, second = second, first

    sources, targets = first, set(second)
    block_members = set(first) | set(second)

    path, cost = _least_cost_path(loaded, adjacency, sources, targets)

    # The interesting part of the route is the stretch BETWEEN the blocks: the
    # portion inside continuous forest is not a gap and is not at risk.
    gap_indices = [i for i in path if i not in block_members]

    measured = [c.resistance for c in loaded if c.resistance is not None]
    low_cut = _percentile(measured, LOW_RESISTANCE_PCT)

    path_km = 0.0
    for a, b in zip(path, path[1:]):
        path_km += math.hypot(
            loaded[a].x_km - loaded[b].x_km, loaded[a].y_km - loaded[b].y_km
        )

    gap_cells = []
    for rank, i in enumerate(gap_indices, start=1):
        cell = loaded[i]
        source = by_id[cell.cell_id]
        gap_cells.append(
            {
                "cell_id": cell.cell_id,
                "rank": rank,
                "lat": round(cell.lat, 5),
                "lon": round(cell.lon, 5),
                "resistance": None
                if cell.resistance is None
                else round(cell.resistance, 2),
                "forest": source.get("forest"),
                "builtup": source.get("builtup"),
                "slope": source.get("slope"),
                "tier": source.get("tier"),
                "nearest_locality": source.get("nearest_locality"),
                "low_resistance": cell.resistance is not None
                and cell.resistance <= low_cut,
            }
        )

    per_cell = {c.cell_id: {"corridor_rank": None, "on_corridor": False} for c in loaded}
    for rank, i in enumerate(path, start=1):
        per_cell[loaded[i].cell_id] = {"corridor_rank": rank, "on_corridor": True}

    narrowest = (
        min(
            (g for g in gap_cells if g["resistance"] is not None),
            key=lambda g: g["resistance"],
            default=None,
        )
        if gap_cells
        else None
    )

    return {
        "status": "modelled",
        "status_label": "Modelled connectivity — not field-verified",
        "claim": (
            "These cells are modelled as the lowest-resistance route between "
            "SGNP and Tungareshwar."
        ),
        "not_claimed": (
            "That leopards use this route. No collar track, camera sequence or "
            "field survey was used to produce or to check it."
        ),
        "formula": (
            "resistance = 100 × (0.45 × built-up + 0.35 × "
            "(1 − forest) + 0.20 × clamp(slope / 25))"
        ),
        "weights": {"builtup": 0.45, "forest_absent": 0.35, "slope": 0.20},
        "blocks": [
            {
                "label": "Southern block (Sanjay Gandhi National Park)",
                "cells": len(first),
                "mean_lat": round(sum(loaded[i].lat for i in first) / len(first), 4),
            },
            {
                "label": "Northern block (Tungareshwar WLS)",
                "cells": len(second),
                "mean_lat": round(sum(loaded[i].lat for i in second) / len(second), 4),
            },
        ],
        "separation_sensitivity": sensitivity,
        "separation_note": (
            "The two forests resolve as separate blocks only at 80% canopy. "
            "At 60% and 70% they are ONE connected block in the WorldCover "
            "data: tree cover still runs between them. What actually severs "
            "the connection is linear infrastructure - a highway and a "
            "railway - which a 1 km grid cannot resolve and which is not in "
            "this surface."
        ),
        "block_rule": (
            f"Endpoints are the two largest contiguous blocks of >= "
            f"{int(FOREST_BLOCK_MIN * 100)}% tree cover, found by flood fill "
            "over the grid. They are derived from the measured canopy, not "
            "from a hand-drawn boundary."
        ),
        "method": (
            "Dijkstra least-cost path on an 8-neighbour graph of the 1 km "
            "grid. Step cost is the mean resistance of the two cells times the "
            "step length. Cells with no resistance measurement are impassable, "
            "never free."
        ),
        "path_cells": [loaded[i].cell_id for i in path],
        "path_length_km": round(path_km, 2),
        "path_cost": round(cost, 1),
        "gap_cells": gap_cells,
        "gap_count": len(gap_cells),
        "narrowest": narrowest,
        "low_resistance_cutoff": round(low_cut, 2),
        "low_resistance_pct": LOW_RESISTANCE_PCT,
        "resistance_stats": {
            "min": round(min(measured), 2),
            "max": round(max(measured), 2),
            "mean": round(sum(measured) / len(measured), 2),
            "measured": len(measured),
            "unmeasured": len(loaded) - len(measured),
        },
        "missing_barriers": MISSING_BARRIERS,
        "barrier_caveat": (
            "NH-48 and the Western Railway run through this gap and are NOT in "
            "the resistance surface. The modelled route therefore crosses more "
            "freely than the real landscape allows."
        ),
        "what_would_verify_it": [
            "GPS-collar tracks across the gap, which is the only direct evidence of use.",
            "A camera sequence showing the same individual on both sides, by rosette match.",
            "Roads and railways joined to the grid, so the barriers enter the surface.",
            "A circuit-theory surface (Circuitscape or Omniscape) in place of a single least-cost path.",
        ],
        "per_cell": per_cell,
    }


def attach_to_cells(geojson: dict[str, Any], bundle: dict[str, Any]) -> int:
    per_cell = bundle["per_cell"]
    touched = 0
    for feature in geojson["features"]:
        props = feature["properties"]
        values = per_cell.get(props["cell_id"])
        props["corridor_rank"] = values["corridor_rank"] if values else None
        props["on_corridor"] = bool(values["on_corridor"]) if values else False
        if values and values["on_corridor"]:
            touched += 1
    return touched


def run(
    geojson_path: Path = GEOJSON_PATH,
    out_path: Path = CORRIDOR_PATH,
    verbose: bool = True,
) -> dict[str, Any]:
    if not geojson_path.exists():
        raise CorridorError(f"{geojson_path} not found; run the ingest first")
    geojson = json.loads(geojson_path.read_text(encoding="utf-8"))
    cells = [f["properties"] for f in geojson["features"]]

    bundle = run_corridors(cells)
    touched = attach_to_cells(geojson, bundle)
    geojson_path.write_text(
        json.dumps(geojson, separators=(",", ":")), encoding="utf-8"
    )

    summary = {k: v for k, v in bundle.items() if k != "per_cell"}
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(summary, indent=1), encoding="utf-8")

    if verbose:
        print(
            f"  modelled route: {len(bundle['path_cells'])} cells, "
            f"{bundle['path_length_km']} km, {bundle['gap_count']} outside "
            "protected land"
        )
        if bundle["narrowest"]:
            n = bundle["narrowest"]
            print(
                f"  lowest-resistance gap cell: {n['cell_id']} "
                f"({n['resistance']}) near {n['nearest_locality']}"
            )
        print(f"  wrote {out_path.relative_to(ROOT)}  ({touched} cells marked)")
    return bundle


def main(argv: list[str] | None = None) -> int:
    import argparse

    parser = argparse.ArgumentParser(description="Aarnya modelled connectivity")
    parser.add_argument("--geojson", type=Path, default=GEOJSON_PATH)
    parser.add_argument("--out", type=Path, default=CORRIDOR_PATH)
    parser.add_argument("--quiet", action="store_true")
    args = parser.parse_args(argv)
    print("Aarnya connectivity")
    run(args.geojson, args.out, verbose=not args.quiet)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
