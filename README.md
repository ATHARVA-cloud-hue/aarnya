# Project NETRA

Ecological intelligence for the Maharashtra Forest Department: early detection
of habitat loss and human–leopard interaction risk across Sanjay Gandhi
National Park, Tungareshwar Wildlife Sanctuary, Aarey and Film City.

Built for MITRA × Mumbai Climate Week 2027, Problem Statement 5 (Biodiversity).

> **Predict where the city traps leopards and people together. Confirm it
> against real evidence. Watch only the confirmed points. Act early. Learn from
> every event.**

---

## Status

All eleven routes are built, tested and verified. Three data feeds are
**pending by design** — they need an agreement, an RTI application or a field
deployment, not more code — and every screen that touches one says so.

| Part | State |
|---|---|
| Data pipeline | Complete, validated against the §0c invariants |
| Driver model + connectivity | Complete, figures pinned by test |
| FastAPI service | Complete, 31 routes |
| Web app | Complete, 11 routes |
| Camera-trap presence | **Pending** — data-sharing agreement |
| Attack / compensation records | **Pending** — RTI application |
| Citizen reports | Mechanism live, **feed pending** — field deployment |

| Route | What it is |
|---|---|
| `/command` | The operational picture: the squeeze, the interface plotted, trigger status |
| `/register` | All 685 cells, virtualised, sortable, with a detail drawer and CSV export |
| `/alerts` | Tier doctrine, the composer, WhatsApp dispatch and the audit trail |
| `/habitat` | Feed 1: how the NDVI surface is built and what it measured |
| `/forecast` | The habitat-loss driver model — explanatory, not yet predictive |
| `/cameras` | Feed 2: the detection funnel, edge hardware, MegaDetector interface |
| `/reports` | Feed 3: intake, verification queue, report mapping |
| `/corridors` | Modelled connectivity between the two forest blocks |
| `/timeline` | The four documented events, with dual exposure figures |
| `/method` | The loop, provenance, thresholds, cost and sources |
| `/admin` | Threshold tuning, recipients, pipeline status |

---

## Quick start

Five commands.

```bash
pip install -r requirements.txt                       # 1
cd web && npm install && npx playwright install chromium   # 2
cd .. && python -m pipeline.ingest --source "<data folder>" --validate   # 3
python -m uvicorn api.main:app --port 8000 &          # 4
cd web && npm run dev                                 # 5  -> localhost:5173
```

`<data folder>` is the directory holding `NETRA_register_spine.shp` and
`.dbf`. The large `.zip` and `.tif` archives are not needed and are not
committed.

Step 3 rebuilds everything the app reads: `cells.geojson`, `meta.json`,
`reference.json`, `forecast.json`, `corridors.json` and the SQLite source
tables. It takes about three minutes, most of it the driver model. Pass
`--skip-model` to skip the fit when only the register changed.

The API is optional for reading. Every read screen works from the bundled
files; the service adds the write path — reports, alerts, dispatch, tuning —
and screens say "API offline" rather than showing an empty state.

### With `make`

```bash
make setup      # dependencies
make pipeline   # rebuild processed data
make dev        # run the app
make test       # pytest, typecheck, Playwright, layout checks
make build      # production build + offline verification
```

Windows does not ship `make`; the Makefile is a thin wrapper and every target
is listed above as a plain command.

---

## Verification

```bash
python -m pytest tests -q                  # 69 tests: pipeline + model
cd web && npm run typecheck                # TypeScript strict, project refs
cd web && npx playwright test              # 11 routes x 4 widths
cd web && node scripts/check-layout.mjs --route /command
cd web && npm run build && node scripts/offline-check.mjs dist
```

`offline-check.mjs` is the one worth knowing about: it serves the production
bundle with **every external host blocked** — tiles, fonts and the API — and
asserts all eleven routes still render their data layers. The brief requires
the app to work when the basemap does not, and this is how that claim is
checked rather than assumed.

---

## Why the pipeline is standard-library only

The build brief specifies `geopandas`, `pyproj`, `rasterio` and `pandas`. **On
this machine those packages cannot be imported.** A Windows Application Control
policy blocks the compiled extension modules shipped in the `pandas` and
`pyproj` wheels:

```
ImportError: DLL load failed while importing dtypes:
An Application Control policy has blocked this file.
```

This reproduces in a clean virtual environment, because the policy matches the
binaries themselves, not their location. It is a system security policy and not
something to work around.

So the two capabilities those libraries would have provided are implemented
directly from their published specifications:

| Module | Replaces | Specification |
|---|---|---|
| [`pipeline/shapefile_reader.py`](pipeline/shapefile_reader.py) | `geopandas` / `fiona` read | ESRI Shapefile Technical Description (July 1998); dBASE III+ table format |
| [`pipeline/projection.py`](pipeline/projection.py) | `pyproj` EPSG:32643 → EPSG:4326 | Snyder, *Map Projections — A Working Manual*, USGS Professional Paper 1395 (1987), ch. 8 |

The ingest therefore depends on nothing outside the standard library, which
also makes it trivially reproducible.

The same policy blocks the statistics stack. `scipy` installs but its compiled
extensions (`_stats_pythran`, `levyst`) are blocked, which takes `scikit-learn`
with it; `statsmodels` goes down with `pandas`. So
[`pipeline/model.py`](pipeline/model.py) implements its estimators against
their published definitions too, over **NumPy only** — which does import:

| Estimator | Replaces | Method |
|---|---|---|
| `ols` | `statsmodels.OLS(cov_type="HC3")` | Normal equations; HC3 from MacKinnon & White (1985); normal-approximation p-values |
| `logit_irls` | `statsmodels.Logit` | Iteratively reweighted least squares; McFadden pseudo-R² |
| `morans_i` | `pysal` / `esda` | Permutation null, 999 draws, seeded |
| `roc_auc` | `sklearn.metrics.roc_auc_score` | Mann–Whitney rank identity, with tied ranks averaged |
| `GradientBoosting` | `sklearn.ensemble.GradientBoostingRegressor` | Least-squares boosting on depth-limited regression trees, subsampled |

These are validated in [`tests/test_model.py`](tests/test_model.py) against
answers known in closed form — a noiseless regression must return its exact
coefficients, simple-regression R² must equal the squared Pearson correlation,
HC3 errors must exceed classical ones under heteroskedasticity, VIF must be 1
for independent predictors, Moran's I must separate a gradient from noise, and
a simulated logistic model must recover its own parameters.

Figures land close to, but not exactly on, the scikit-learn reference run
(`netra_model.py`) — split-tie handling and RNG streams differ. The headline
numbers are reproduced to three decimals; permutation importance and the
spatial-block R² differ in the second decimal and the UI says so.

### How the hand-rolled projection is validated

Reimplementing a projection is only acceptable if it can be checked against an
independent implementation. It can be, exactly:

Section 0c of the brief quotes the grid's WGS84 bounding box as
**lon 72.82257 … 73.02499, lat 19.11108 … 19.52651**. Those figures were
produced by a GDAL-based toolchain (Google Earth Engine), from the CSV export
that carries one **centroid** per cell. Reprojecting the 685 cell centroids
with `projection.py` reproduces that box **to all five decimal places**:

```
bbox, centroids   lon 72.82257..73.02499  lat 19.11108..19.52651
brief §0c         lon 72.82257..73.02499  lat 19.11108..19.52651
```

Five decimal places of latitude is about one metre. That agreement, against a
figure this codebase did not produce and could not have tuned toward, is what
validates the Snyder series against the GDAL toolchain.

Two further checks run on every pipeline execution, in
`projection.selftest()`: a forward/inverse round-trip over a lattice covering
the study area (worst error 1.4 × 10⁻⁹ degrees, the truncation limit of the
sixth-order series — about 0.16 mm), and the exact structural identities of
UTM zone 43 (origin and central meridian).

> Note the distinction between the two bounding boxes the pipeline prints. The
> **polygon** box (lon 72.81775 … 73.02980) is half a cell wider on every side
> than the **centroid** box, because the cells are 1 km across. The brief
> quotes the centroid box; comparing against the polygon box would show a
> spurious ~500 m discrepancy.

Also note: the local copies of the shapefile have **no `.shx` and no `.prj`**.
Neither is needed — records are walked from the `.shp` record headers, and the
source CRS is set explicitly to EPSG:32643.

---

## Validation

`python pipeline/ingest.py --validate` reproduces every verified figure in §0c:

```
cells loaded          685
ndvi_loss min/max     -0.076410 / 0.129725
ndvi_loss mean        0.002748   (null in 4 cells)
total population      6,196,385
tier cut-offs         red>=72.91 orange>=55.34 yellow>=27.28
tiers                 red 21 | orange 55 | yellow 123 | green 486
habitat trigger       51 cells fire (ndvi_loss >= 0.05)
```

Validation is split in two, so a new data export does not require a code
change:

- **Structural checks** always run: row counts agree, every ring is closed,
  every cell is 1 km across, ids are unique, shares are in 0–1, nulls are
  preserved, and no pending feed carries a value.
- **Baseline checks** compare against a named entry in `BASELINES` — the
  verified §0c figures for the current 2 km-buffer spine.

### Dropping in a wider-buffer export

The grid is clipped to the protected areas plus a 2 km buffer, but the
documented Vasai Fort animal ranged about 9 km out of Tungareshwar. A wider
export needs no code change:

```bash
python pipeline/ingest.py --source-stem NETRA_register_spine_6km
```

With an unrecognised stem the structural checks still run, the baseline value
checks are skipped, and the observed statistics are printed so they can be
adopted as a new `BASELINES` entry. The only requirement is that the `.dbf`
carries the six expected columns (`pop`, `forest`, `slope`, `builtup`,
`people`, `ndvi_loss`); anything else is rejected with a clear message rather
than silently mis-ingested.

---

## Architecture

```
netra/
├─ pipeline/           # stdlib-only ingest: shapefile -> GeoJSON + SQLite
│  ├─ shapefile_reader.py   SHP + DBF reader
│  ├─ projection.py         UTM 43N <-> WGS84, with self-test
│  ├─ derive.py             section 6 metrics (interface, exposure, tiers)
│  ├─ reference.py          every sourced figure, with its citation
│  └─ ingest.py             orchestration, validation, outputs
├─ web/                # React 18 + TypeScript + Vite + Tailwind
│  ├─ src/lib/              Zod schemas, data access, selectors, store
│  ├─ src/components/       shell, map, error boundaries, primitives
│  ├─ src/panels/           one file per Command Centre panel
│  ├─ src/screens/          route-level screens
│  └─ scripts/              screenshot and layout checkers
├─ data/processed/     # netra.sqlite (generated)
└─ tests/              # pytest, pipeline invariants
```

`pipeline/reference.py` is the single source of truth for every figure NETRA
shows that is not computed from the exports. It is serialised to
`web/public/data/reference.json`, so the UI never holds a second, drifting copy
of a sourced number and each fact carries its citation.

---

## Honesty rules

These are hard requirements, and the reason the system is credible to a forest
officer:

- **Every layer is labelled Live or Pending, visibly.** Live: the cell grid,
  NDVI habitat change, population, forest/built-up share, slope. Pending:
  camera-trap presence, attack and compensation records, citizen reports —
  these need a data-sharing agreement or an RTI application and are published
  nowhere.
- **Only 1 of 3 escalation triggers is live.** The rule needs 2 of 3, so NETRA
  **holds escalation** and ranks by exposure instead. This is displayed as the
  deliberate design choice it is, not hidden.
- **Nulls stay null.** Four cells have no NDVI measurement. They render as
  "no data" with their own legend swatch, never as 0, which would assert "no
  habitat loss measured here". Their exposure score renormalises the remaining
  weights and is flagged partial.
- **Nothing is fabricated.** No leopard detections, incident counts or report
  volumes are invented to make a screen look busy.
- **A model that fails is reported as failing.** The driver model on
  `/forecast` is labelled *Explanatory — not yet predictive*, and its
  spatial-block cross-validation score is displayed at the same size as the
  flattering random-fold score. See below.

### Known limitation: the driver model is not a forecaster

`/forecast` fits a single-period model of measured NDVI loss. It explains
18.2% of the variance (20.6% with spatial terms) and classifies *where* loss
occurred well (AUC 0.836). It cannot predict where loss happens next, and the
page leads with that:

| Cross-validation | R² | What it means |
|---|---|---|
| Random folds | **+0.13** | Looks useful — and leaks. Test cells sit beside their own training neighbours. |
| Spatial blocks (5×5) | **−0.44** | A whole region held out. Worse than predicting that region's mean. |

The gap between those two numbers *is* the leakage, and the outcome clusters
strongly in space (Moran's I +0.359, p ≤ 0.001) with the clustering surviving
every specification (residuals +0.258 after OLS, +0.236 after spatial lag-X).
One interval is not enough to forecast a new area.

Two further caveats are stated on the page rather than in a footnote: 7 of 10
candidate predictors have VIF > 5, so individual coefficients are unstable and
the permutation-importance ranking is the more reliable read; and two of the
brief's drivers — **roads** and **mining/quarrying** — are shown as *Pending*,
because the Geofabrik OSM extract that carries them has not yet been joined to
the grid. They are absent from the model, not estimated.

The one robust finding is **slope**: each +1 SD multiplies the odds of a loss
event by 0.033 (p = 0.001), and it is first in permutation importance in every
specification. Steep ground resists clearing.

Headline figures are pinned by `ingest.FORECAST_BASELINE` and asserted by
[`tests/test_model.py`](tests/test_model.py), including the two *bad* numbers —
if the spatial-block R² ever turned positive without a multi-year panel behind
it, the suite goes red rather than quietly improving the story.

### Known limitation: grid extent

> **Grid buffer 2 km. Documented leopard movement up to 9 km. Two of four
> documented events fall outside the current extent.**

Gorai-Uttan (Mar 2023) lies 6.3 km beyond the western edge and Vasai Fort
(Mar 2024) 5.0 km beyond it. This is a methodological limitation, not a data
error, and it is stated on `/timeline` and in the provenance table.

### Known limitation: incident alignment

For the two events that *are* inside the grid, the exact containing cell scores
low:

| Event | Cell | Exposure of that cell | Worst cell within 2 km |
|---|---|---|---|
| Jul 2023 Film City | C071 | 7.6 (green) | **52.1** (C057, yellow) |
| Jan 2024 Aarey | C044 | 8.8 (green) | **59.5** (C031, orange) |

The Aarey biogas-pit coordinate falls in a cell that is 98% tree cover —
forest interior — while the flagged interface cells are its immediate
neighbours. NETRA reports **both** figures and does not claim exact-cell
alignment. A leopard ranges kilometres, so the neighbourhood, not the 1 km
cell, is the right unit of analysis.

---

## Derived metrics

**Interface index** — the mathematical heart of the thesis:

```
interface = clamp(4 × forest × builtup, 0, 1)
```

It peaks at a 50/50 mix, which is precisely the squeezed park edge. A cell that
is pure forest or pure city scores 0, and neither is where conflict happens.

**Exposure score** (0–100):

```
exposure = 100 × (0.40 × interface
                + 0.35 × clamp(ndvi_loss / 0.08, 0, 1)
                + 0.25 × clamp(people / 25000, 0, 1))
```

**Tier cut-offs** are percentiles of the real distribution, stated openly in
the UI: 97th → Priority, 89th → Elevated, 71st → Watch, else Normal.

---

## Basemap

MapLibre GL with **OpenFreeMap** vector tiles — no API key, no account. The
basemap layers are authored in the NETRA palette so they read as context and
never compete with the tier colours.

The map's style starts as a flat dark canvas with **no network dependency**, so
the 685 cells always render. The basemap is attached on top of that as a
progressive enhancement; if the tiles fail, the cells still draw and the UI
says the basemap is offline.

---

## Sources

- WCS-India and Maharashtra Forest Department, *Living with Leopards: a
  two-year report (2023–2025)*
- Surve, Sathe, Athreya et al. (2022), *Leopards in the City*, Frontiers in
  Conservation Science
- Sentinel-2 L2A via Google Earth Engine · ESA WorldCover 10 m · WorldPop India
  2020 (100 m constrained) · SRTM 30 m · WDPA/WDOECM Nov 2026
- MITRA × Mumbai Climate Week Hackathon 2027 Guidebook, Problem Statement 5
