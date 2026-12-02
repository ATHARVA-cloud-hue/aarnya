# PROJECT AARNYA — BUILD BRIEF FOR CLAUDE CODE

**Read this entire file before writing a single line of code.**

You are building a production-grade, government-facing web application for the
Maharashtra Forest Department. This is a hackathon submission (MITRA × Mumbai
Climate Week 2027, Problem Statement 5) but it must look and behave like a real
operational system, not a demo.

A previous attempt produced a single static HTML file. **That is explicitly
rejected.** This must be a properly architected application with a build system,
a component tree, a typed data layer, a real map engine, tests, and a dev server.

---

## 0. FIRST TASK — ACQUIRE THE DATA

Do this before anything else. Do not scaffold the app until the data is in hand
and you have inspected it.

### 0a. Local folder (primary source)

```
C:\Users\Atharva Wadekar\OneDrive\Documents\Climate Change
```

Files present (verified):

| File | Size | What it is |
|---|---|---|
| `NETRA_register_spine.shp` + `.dbf` | 93 KB / 82 KB | **THE CORE DATASET.** 685 × 1 km polygon cells, EPSG:32643, with real attributes |
| `NETRA_ndvi_loss_per_cell_v3.shp` + `.dbf` | 93 KB / 31 KB | Earlier NDVI-only export, same geometry |
| `NETRA_ndvi_loss_per_cell.shp` | 291 KB | First export, unclipped, larger extent |
| `ind_ppp_2020_constrained.tif` | 531 MB | WorldPop India, 100 m, constrained, 2020 |
| `WDPA_WDOECM_Nov2026_Public_IND_shp.zip` | 526 MB | WDPA protected areas, all India (nested zips inside) |
| `western-zone-261129-free.gpkg.zip` | 523 MB | OSM GeoPackage — Maharashtra/Gujarat/Goa: buildings, roads, landuse, places |
| `Living with leopards - 2 year report_compressed (1).pdf` | 7.9 MB | WCS-India + Forest Dept, 2023–2025. **Source of truth for all field numbers** |
| `MITRA x MCW HACKATHON 2027_Guidebook.pdf` | 4.1 MB | Problem statement and deliverables |

### 0b. Google Drive (preferred for the tabular data)

Drive folder: https://drive.google.com/drive/u/0/recent

**Fetch `NETRA_register_CSV.csv` (file id `1QWj_hTsio50LxMOMmVIEL0QHj404V_dW`, 97 KB).**
This is the cleanest source — a Google Earth Engine export with one row per cell
and explicit coordinates. Columns:

```
lon, lat, ndvi_loss, pop, people, forest, builtup, slope
```

The Drive folder also holds the full shapefile sets (`.shp .shx .dbf .prj .cpg .fix`)
for `NETRA_register_spine`, `NETRA_ndvi_loss_per_cell_v3` and `NETRA_ndvi_loss_per_cell`.

**Join rule:** the CSV gives attributes + centroids; the `.shp` gives exact polygon
rings. Shapefile record order matches `.dbf` row order exactly (1-indexed). Join the
CSV to the polygons on centroid proximity (tolerance 0.002°) or on record order after
verifying both have 685 rows.

### 0c. Verified schema and statistics — use these to validate your ingest

685 records. If you get a different count, your ingest is wrong.

| Field | Meaning | Range | Mean |
|---|---|---|---|
| `ndvi_loss` | NDVI drop, 2022/23 → 2025/26 dry season. Positive = greenness lost | −0.0764 … 0.1297 | 0.0028 |
| `forest` | Share of cell under tree cover (ESA WorldCover class 10) | 0 … 1 | 0.521 |
| `builtup` | Share of cell built-up (WorldCover class 50) | 0 … 0.927 | 0.164 |
| `pop` | WorldPop mean persons per 100 m pixel | 2.14 … 546.08 | 90.7 |
| `people` | `pop × 100` ≈ persons per km² cell | 0 … 54,608 | 9,046 |
| `slope` | Mean slope, degrees (SRTM 30 m) | 0 … 27.41 | 6.61 |

- Total population inside the grid: **6,196,391**
- 4 cells have null `ndvi_loss` (water / bare rock — preserve as null, never coerce to 0)
- Bounding box (WGS84): lon **72.82257 … 73.02499**, lat **19.11108 … 19.52651**
- Projection of the shapefile: **EPSG:32643** (UTM 43N). Reproject to EPSG:4326 for the map.

---

## 1. THE PROBLEM (verbatim from the guidebook)

> **Problem Statement 5 — Ecological Intelligence** (Theme 2: Biodiversity)
> "A 2024 survey by WCS-India and the Maharashtra Forest Department identified 54
> adult leopards in and around Sanjay Gandhi National Park, one of the highest
> densities recorded in any city. How might Mumbai and MMR combine **satellite data**,
> **citizen science** and **sensors** to detect habitat loss early and predict where
> human-wildlife encounters will shift next?"

Hackathon deliverables are a PPT and a 2-minute pitch video. **This app is the live
prototype demonstrated in that video.** Every screen must be screen-recordable and
legible at 1080p.

---

## 2. THE SOLUTION — PROJECT Aarnya

### 2.1 Core thesis

Do not track leopards. You cannot collar 54 animals — permits, ₹2–3 lakh per collar,
and India's landmark study collared five. Instead:

> **Predict where the city traps leopards and people together. Confirm it against real
> evidence. Watch only the confirmed points. Act early. Learn from every event.**

### 2.2 The five-stage loop

1. **Collect** — historical incident records, RTI data, old maps
2. **Predict** — satellite risk surface (Sentinel-2 NDVI change, land cover, population)
3. **Confirm** — the *validation gate*: stack independent clues, then ground-truth
4. **Watch** — cheap edge-AI cameras at confirmed cells only
5. **Act** — tiered alerts to the smallest group that can act
6. **→ Learn** — every confirmed event and false alarm retrains stage 2

Stage 3 is the heart. Nothing escalates on a single clue.

### 2.3 "Grid + 3 Feeds + 1 Register"

- **Grid** — 1 km cells over SGNP, Tungareshwar WLS, Aarey, Film City + 2 km buffer
- **Feed 1 — Satellite**: quarterly Sentinel-2 NDVI change (+ Sentinel-1 radar for monsoon)
- **Feed 2 — Sensors**: camera traps, leopard-nights per cell, rosette re-identification
- **Feed 3 — Citizens**: WhatsApp/form intake — photo, time, map pin, type; a trained
  volunteer marks each report *verified* or *unverified*
- **Register**: one row per cell per month
- **Flag rule**: a cell escalates when **2 of 3** triggers fire
- **Cycle**: monthly 30-minute review with the Range Forest Officer, WCS-India and the
  volunteer coordinator → top 5 red cells, one action each

**Asymmetry rule (important):** a camera confirmation is stronger evidence than an
unverified WhatsApp message. A cell must **not** go red on habitat loss + citizen
reports alone without at least one camera confirmation or volunteer-verified sighting.

---

## 3. THE ALERTING DOCTRINE — THE MOST IMPORTANT SECTION

Mumbai's leopards walk past people nightly without incident. The WCS report is
explicit: allowing a leopard undisturbed passage often leads to natural resolution.

> **If Aarnya screams every time a leopard appears, you create crowds, crowds create
> panic, panic creates mobs, and mobs are what actually get people and leopards
> killed. An over-alerting system is worse than no system.**

The app must *embody* this restraint, not just describe it.

| Tier | Condition | Who is notified | Action |
|---|---|---|---|
| **GREEN** | Leopard deep inside the park | **Nobody.** Logged only | Normal life. Silence is the correct response |
| **YELLOW** | At a pinch point, moving cityward | Forest guard + local response volunteer **only** | Quiet heads-up. No public alert, so no crowd forms if the animal turns back |
| **ORANGE** | Inside a settlement buffer | Residents (SMS + WhatsApp group), Primary Response Team | Calm safety instructions — *not* alarm. Dispatch PRT. Trigger strobe deterrent |
| **RED** | Confined in a building, well or biogas pit, **or** an injury has occurred | Rescue team, police, medical, district control | Full rescue protocol. **Crowd control happens FIRST**, before the animal is approached |

**Maharashtra already funds the human half.** Junnar Forest Division runs ~400 Primary
Rescue Team members and reunited 185 leopard cubs with their mothers over five years.
Aarnya does not replace the rescuers — **it tells them where to be, twenty minutes earlier.**

---

## 4. VERIFIED FACTS — DO NOT INVENT NUMBERS

Everything below is sourced. If a figure is not here and not in the data, do not put
it on screen.

**Population and density**
- SGNP 2024: **54 adult leopards + 4 cubs**. 2023: 52 adults + 6 cubs. TWLS 2024: 3 adults
- Density **26.34 ± 4.96 per 100 km²** (Surve et al. 2022, *Leopards in the City*)
- Surrounding human density ~**20,000 people/km²**, pressing on three sides

**Geography**
- SGNP ≈ 19°08′–19°21′N, 72°53′–72°58′E; elevation 30–500 m
- TWLS ≈ 19.301–19.475°N, 72.852–73.002°E; hilly, fragmented from SGNP by a National
  Highway and railway lines

**Survey effort**
- 140+ camera stations, ~2,800 trap nights, **47,000+ images analysed**, **900+ leopard
  captures** → roughly **98% of frames are empty**
- 2024 census: 90 camera traps (57 SGNP + 33 TWLS), Feb–Jun 2024

**Documented interaction events** (plot these — they are your ground truth)
| Date | Place | Lat, Lon | What happened |
|---|---|---|---|
| Mar 2023 | Gorai-Uttan | 19.248, 72.785 | Female caged in a mangrove area, released, monitored to Feb 2024 |
| Jul 2023 | Film City | 19.165, 72.892 | Sighting on a television set; cameras deployed |
| Jan 2024 | Aarey Milk Colony | 19.148, 72.874 | Three cubs found in a deserted biogas pit; reunion attempt failed |
| Mar 2024 | Vasai Fort | 19.330, 72.812 | Adult male `2024_LT2` roamed ~9 km from TWLS, stayed ~25 days |

- Aarey road-kill risk prompted **31 recommended underpasses** and speed breakers
- Last leopard attack on a human: **2017**

**Historical nuance — include it, it earns credibility**
The 2002–04 attack spike was caused by **releasing captured leopards into SGNP**, not
by construction (84 of 176 incidents). Do not blame metro/tunnel building for that
spike. Habitat loss is real and measurable; the attack history has a different cause.

**Cost position**
- Tamil Nadu's AI leopard alert system: **₹7.24 crore**
- Aarnya pilot: **₹40–65 lakh**
- Satellite imagery ₹0 · MegaDetector ₹0 · EarthRanger ₹0 · LoRaWAN: no SIM, no monthly bill

---

## 5. REQUIRED TECH STACK — NON-NEGOTIABLE

A single HTML file is a failing grade. Build this:

**Frontend**
- **React 18 + TypeScript + Vite** (strict mode on)
- **Tailwind CSS** with a custom theme (tokens in §7), plus `tailwind-merge` + `clsx`
- **React Router** for real routes (`/command`, `/register`, `/alerts`, …)
- **TanStack Query** for data fetching/caching; **Zustand** for UI state
- **MapLibre GL JS** for the map — open source, no API key, vector rendering.
  Basemap: a free style (e.g. OpenFreeMap or a self-hosted style JSON). Must degrade
  gracefully to a plain dark canvas with the GeoJSON overlays if tiles fail
- **Recharts** (or **visx**) for charts — never hand-rolled SVG for standard charts
- **Framer Motion** for restrained transitions only (no decorative animation)
- **lucide-react** for icons

**Backend**
- **FastAPI (Python 3.11+)** — serves the register, handles alert dispatch, report intake
- **SQLite via SQLModel/SQLAlchemy** — cells, reports, alerts, dispatch log, audit trail
- **Pydantic v2** models shared as the API contract; generate TS types from the OpenAPI schema
- **Uvicorn**, CORS configured for the dev server

**Data pipeline (Python, `/pipeline`)**
- `geopandas`, `shapely`, `pyproj`, `rasterio`, `pandas`
- Reads the shapefiles / CSV / GeoTIFF, reprojects 32643 → 4326, computes derived
  fields, writes `web/public/data/cells.geojson` + seeds the SQLite DB
- Idempotent, re-runnable, with a `--validate` flag asserting the 685-row and
  range checks from §0c

**Quality**
- **Vitest** + **React Testing Library** for units; **Playwright** for E2E across every route
- **ESLint + Prettier + TypeScript strict**; `pytest` for the pipeline and API
- `docker-compose.yml` to run API + web together
- A `Makefile` or `npm run` scripts: `setup`, `pipeline`, `dev`, `test`, `build`

**Repo layout**
```
netra/
├─ pipeline/        # python ingest + derive
├─ api/             # fastapi service
├─ web/             # react + vite + ts
├─ data/raw/        # fetched source files (gitignored)
├─ data/processed/  # geojson, sqlite
├─ tests/
├─ docker-compose.yml
└─ README.md
```

---

## 6. DERIVED METRICS — COMPUTE THESE IN THE PIPELINE

**Interface index** — the mathematical heart of the thesis:
```
interface = clamp(4 × forest × builtup, 0, 1)
```
Peaks at a 50/50 mix, which is precisely the squeezed park edge. A cell that is pure
forest or pure city is *not* where conflict happens.

**Exposure score** (0–100):
```
exposure = 100 × (0.40 × interface
                + 0.35 × clamp(ndvi_loss / 0.08, 0, 1)
                + 0.25 × clamp(people / 25000, 0, 1))
```

**Tier cut-offs** — use percentiles of the real distribution and *state them in the UI*:
97th → Priority (red), 89th → Elevated (orange), 71st → Watch (yellow), else Normal (green).
With the current data this yields ≈ **21 red, 55 orange, 123 yellow, 486 green**.

**Trigger 1 (habitat)**: `ndvi_loss ≥ 0.05` → fires on ≈51 cells.

Make all thresholds **configurable at runtime** via an admin screen and persisted to
the DB — the Forest Department must be able to tune them with WCS-India.

---

## 7. DESIGN SYSTEM

Wildlife-aligned, government-serious. A dark operations-room theme.

```
--bg        #0B1410   deep forest black
--bg-2      #101C15
--panel     #13211A
--panel-2   #182A1F
--panel-3   #1E3327
--line      #24402E
--line-2    #2F5239
--text      #E9F0EA   bone
--muted     #8CA394
--dim       #62796B
--forest    #4FA37A   primary accent
--amber     #D08A3C   secondary accent
--gold      #E0B050

tier.green  #3FA55F
tier.yellow #E3BC4A
tier.orange #E08A3C
tier.red    #D6473C
```

**Type**: `Inter` for UI, `JetBrains Mono` for all numbers, IDs and coordinates.
Headings 500–700 weight only. Base size 13.5–14 px (this is a dense data product).

**Proportion rules — the previous build failed on these, do not repeat it:**
- The study area is tall and narrow (~1:2). A map in a wide container leaves dead
  space. Therefore: **put the map in a column sized to its own aspect** (~400 px wide
  against a ~740 px tall viewport) and fill the remaining width with real content.
- Use a **three-column** layout on the main screen: map | analysis | status.
- **No panel may be more than ~35% empty.** If a panel looks sparse, it is the wrong
  size — resize it, do not pad it.
- **No screen may require horizontal scrolling** at 1920, 1600, 1366 or 1280 px.
- Target information density: comparable to Bloomberg Terminal or Grafana. Generous
  internal padding (12–16 px), tight external gaps (12–14 px).
- Flat surfaces. No gradients, no drop shadows, no glassmorphism. Saturated colour is
  reserved for tier status *only*.

---

## 8. SCREENS — BUILD ALL OF THESE

### 8.1 `/command` — Command Centre
- KPI strip: 54 leopards · 26.34 per 100 km² · 685 cells · 6.2 M people · 54,608 densest
  cell · 21 priority cells · 51 habitat alerts
- **Map** (MapLibre): 685 cells as a GeoJSON fill layer, switchable thematic layers —
  exposure tier / interface / habitat loss / population / forest cover. Protected-area
  outlines. Markers for the four documented sites. Hover tooltip, click → cell detail.
  Pan, zoom, scale bar, legend.
- **"Where the squeeze is"**: top 7 cells by exposure, ranked bars
- **"The interface, plotted"**: scatter of `forest` (y) vs `builtup` (x), coloured by
  tier. Annotate the diagonal band. *This chart is the single best explanation of the
  entire thesis — make it excellent.*
- **Escalation triggers** panel showing live/pending status per trigger
- **Alert tiers** with live counts and one-line doctrine
- **Documented interaction sites** feed

### 8.2 `/register` — Risk Register
- Virtualised table of all 685 cells (TanStack Table + virtual scrolling)
- Columns: cell id, tier, exposure (with inline bar), ndvi_loss, interface, people,
  forest, triggers (H/P/R chips), nearest locality
- Sort on every column, filter by tier, full-text search, column visibility toggle
- Click a row → **detail drawer**: full attribute profile, a mini-map of that cell,
  trigger status, distance to nearest documented incident, "Draft alert for this cell"
- CSV export (server-generated download, plus clipboard fallback)

### 8.3 `/alerts` — Alerts & Dispatch
- The four tier cards with full doctrine text
- **Alert composer**: select tier + cell → generates the tier-appropriate message
  (templates in §9), editable before sending
- **WhatsApp dispatch** (see §9)
- Recipient groups per tier, editable
- **Dispatch log** persisted to the DB with timestamp, operator, tier, cell, channel,
  and delivery status — this is an audit trail, treat it as one
- Response capacity panel (Junnar PRT figures)

### 8.4 `/habitat` — Feed 1, Habitat Change
- Method walkthrough (6 steps: cloud-mask → median composite → NDVI → mask to prior
  vegetation → clip to protected areas → average into cells)
- Histogram of `ndvi_loss` across the grid
- Ranked table of greatest measured loss
- Map restricted to the loss layer
- State plainly that 4 cells have no data and why

### 8.5 `/cameras` — Feed 2, Camera Network
- Detection funnel: 47,000 frames → ~900 leopard captures → near-edge → escalated cells
- MegaDetector pipeline explainer (Microsoft AI for Good Lab, runs on-device)
- Edge hardware spec per station: PIR sensor, IR camera, Raspberry Pi/Jetson Nano,
  LoRaWAN radio, solar + battery, rosette re-identification
- **Image upload + inference stub**: accept camera-trap images, POST to the API, return
  animal/person/vehicle/empty. Wire the real MegaDetector (`pip install PytorchWildlife`)
  behind a feature flag; if weights are unavailable, return a clearly-labelled stub —
  never fake a detection result
- Status banner: this feed awaits the Forest Dept / WCS-India data-sharing agreement

### 8.6 `/reports` — Feed 3, Citizen Reports
- Intake form: type (sighting / pugmark / livestock kill / pet kill / scat), locality,
  **map pin picker**, description, photo upload
- Submits to the API and persists
- **Verification queue**: volunteer marks verified / rejected; only verified reports
  count toward a trigger
- Map of report pins, coloured by verification state
- WhatsApp intake deep link

### 8.7 `/corridors` — Connectivity (new screen, from the tech stack)
- Explain resistance surface, circuit theory (Circuitscape), least-cost path, pinch points
- Build a resistance surface from the real data: `resistance = f(builtup, slope, 1 − forest)`
- Render it as a map layer and highlight the narrow gaps between SGNP and TWLS
  (the National Highway and railway fragmentation is a real, documented barrier)

### 8.8 `/timeline` — Incident History
- The four documented events on a timeline, cross-referenced to the cells they fall in
- Show whether the satellite-flagged hotspots coincide with documented incidents —
  **this is the validation story** (the western/southern edge cells near Aarey and
  Vasai Fort should align)
- Placeholder rows for RTI-sourced attack and ex-gratia compensation records

### 8.9 `/method` — Method & Sources
- The five-stage loop diagram
- **Data provenance table**: every layer with source and status (Live / Pending)
- Thresholds currently in use, with the percentile basis stated
- Cost position table
- Full source list
- The verbatim problem statement

### 8.10 `/admin` — Settings
- Tune tier percentiles and the habitat threshold; recompute and persist
- Manage alert recipient groups
- Re-run the data pipeline; show last-sync timestamp per layer

---

## 9. WHATSAPP INTEGRATION

Implement **three layers**, in this order of preference:

1. **WhatsApp Business Cloud API** (Meta Graph API) — real broadcast to ward-level
   groups. Put `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_ID` in `.env`. Template messages
   for each tier. **Never commit credentials.**
2. **Twilio WhatsApp** as an alternative provider behind the same interface
3. **`https://wa.me/?text=<urlencoded>` deep link** as the always-available fallback —
   opens a real chat with the message pre-filled so an operator reviews before sending

Abstract these behind a single `AlertChannel` interface so the provider is swappable.
Also implement SMS fallback (Twilio) for non-smartphone households.

**A human operator must always confirm before a message goes out.** No auto-send. Log
every dispatch to the audit trail.

### Message templates (use this exact wording — it was written to prevent mobs)

**GREEN** — not sent. Logged only.

**YELLOW**
```
Aarnya · YELLOW — {locality} (cell {id})
Leopard movement detected at a corridor pinch point heading toward settlement.
Please keep watch and report any sighting. No public alert has been issued.
— SGNP Control Room
```

**ORANGE**
```
Aarnya · ORANGE — {locality} (cell {id})
A leopard has been detected near your area.

Please:
• Stay indoors after dark
• Bring pets and livestock inside
• Do NOT go out to look for it
• Keep children indoors

The response team is on its way. If you stay indoors there is no immediate
danger — leopards usually move on by themselves.
— Maharashtra Forest Department / SGNP
```

**RED**
```
Aarnya · RED — {locality} (cell {id})
A leopard is confined and a rescue is under way.

PLEASE DO NOT GATHER AT THE SITE.
Crowds endanger both people and the animal, and delay the rescue.

Clear the area and follow instructions from forest staff and police.
— Maharashtra Forest Department / SGNP Rescue
```

---

## 10. HONESTY RULES — THESE ARE HARD REQUIREMENTS

This system will be shown to forest officers. Credibility is the product.

- **Label every data layer Live or Pending** in the UI, visibly.
  - **Live**: cell grid, protected-area boundaries, NDVI habitat change, population,
    forest/built-up, slope — all computed from the real exports
  - **Pending**: camera-trap presence, attack/compensation records, citizen reports —
    these require an RTI application or a data-sharing agreement and are **not published
    anywhere**
- **Never fabricate** leopard detections, incident counts, or report volumes to make a
  screen look busy. A pending feed shows as pending.
- Only **1 of 3 escalation triggers is currently live**. The system must therefore rank
  by exposure and **hold escalation**, displaying this as a deliberate design choice —
  because it is one.
- Nulls stay null. Four cells have no NDVI data; show "no data", never 0.
- Show the thresholds and the percentile basis openly so anyone can check them.
- Cite sources on screen where a figure comes from the WCS report or a paper.

---

## 11. ROBUSTNESS — "I DO NOT WANT MY SYSTEM TO CRASH"

- React **error boundaries** per route — one broken panel must never white-screen the app
- Every async call has loading, empty, and error states. No infinite spinners
- The app must render **fully offline** once built: bundle the processed GeoJSON, do not
  depend on a live tile server for core function. If the basemap fails, the data layers
  still draw on a dark canvas
- TypeScript strict; no `any`; runtime-validate API responses with Zod
- Guard every map operation — MapLibre throws if a layer is added twice or a source is
  missing. Check before add, clean up on unmount
- Debounce search and filter inputs; virtualise the 685-row table
- `pytest` on the pipeline asserting the §0c invariants (685 rows, ranges, null count)
- **Playwright E2E that visits every route, asserts the main heading renders, clicks the
  primary interaction, and fails on any console error.** Run it before you declare done
- Test at 1920, 1600, 1366 and 1280 px and assert no horizontal overflow

---

## 12. DELIVERABLES

1. Working repo with `README.md` — setup in under five commands
2. `make setup && make pipeline && make dev` brings the whole thing up
3. All ten routes implemented and tested
4. A production build that runs offline
5. `SOURCES.md` listing every dataset, licence and citation
6. A short `DEMO.md` — a 2-minute click-path for the pitch video, screen by screen

---

## 13. DO NOT

- Do not produce a single static HTML file
- Do not invent data, counts, or detections
- Do not use a mapping service that needs a paid API key
- Do not auto-send any WhatsApp or SMS message without operator confirmation
- Do not commit `.env`, tokens, or the 500 MB raw archives
- Do not leave panels half-empty or let a screen scroll sideways
- Do not use gradients, glows or decorative animation
- Do not claim a pending feed is live

---

## 14. WHERE TO START

1. Fetch the CSV from Drive and the shapefiles from the local folder
2. Write `pipeline/ingest.py`, validate against §0c, emit `cells.geojson` + SQLite
3. Scaffold Vite + React + TS + Tailwind with the §7 tokens
4. Build `/command` first — map, scatter, KPI strip — and get the proportions right
   before building anything else
5. Then the register, then alerts, then the feeds, then method/admin
6. Write the Playwright suite as you go, not at the end

Build it as if a Range Forest Officer will open it on Monday morning.
