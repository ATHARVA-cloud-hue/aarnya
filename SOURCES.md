# Sources

Every dataset, model and report Aarnya uses, with its licence and citation.

Nothing in this project was purchased. Everything below is open data, open
weights or an open platform, which is the point: a forest division should be
able to reproduce this work without a procurement cycle.

---

## 1. Primary dataset

### Aarnya register spine

| | |
|---|---|
| **File** | `NETRA_register_spine.shp` + `.dbf` |
| **Contents** | 685 one-kilometre polygon cells, EPSG:32643 |
| **Columns** | `pop`, `forest`, `slope`, `builtup`, `people`, `ndvi_loss` |
| **Extent** | SGNP, Tungareshwar WLS, Aarey and Film City, plus a 2 km buffer |
| **Produced by** | Google Earth Engine export, composited from the open datasets in §2 |
| **Licence** | Derived product; each input's licence in §2 governs its contribution |

The pipeline reads this file and nothing else. It is not committed to the
repository — pass its folder with `--source`.

**Known limitation.** Grid buffer 2 km. Documented leopard movement up to
9 km. Two of four documented events fall outside the current extent.

---

## 2. Satellite and geospatial datasets

### Copernicus Sentinel-2 Level-2A

| | |
|---|---|
| **Use** | NDVI for both dry seasons; the habitat-change surface |
| **Bands** | B8 (NIR) and B4 (Red); SCL and cloud probability for masking |
| **Window** | Dry season 2022/23 → dry season 2025/26 |
| **Provider** | European Space Agency / European Commission, Copernicus Programme |
| **Licence** | [Legal notice on the use of Copernicus Sentinel Data](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice) — free, full and open |
| **Citation** | Contains modified Copernicus Sentinel data (2022–2026) |

### ESA WorldCover 10 m v200

| | |
|---|---|
| **Use** | Tree-cover share (class 10) and built-up share (class 50) per cell |
| **Provider** | European Space Agency / WorldCover consortium |
| **Licence** | CC BY 4.0 |
| **Citation** | Zanaga, D. et al. (2022). *ESA WorldCover 10 m 2021 v200*. Zenodo. https://doi.org/10.5281/zenodo.7254221 |

### WorldPop 2020, 100 m constrained (India)

| | |
|---|---|
| **Use** | Population per cell (`people`), and mean persons per 100 m pixel (`pop`) |
| **Product** | `ind_ppp_2020_constrained` |
| **Provider** | WorldPop, University of Southampton |
| **Licence** | CC BY 4.0 |
| **Citation** | WorldPop (2020). *Global High Resolution Population Denominators Project*. https://dx.doi.org/10.5258/SOTON/WP00660 |

### SRTM 30 m digital elevation model

| | |
|---|---|
| **Use** | Mean slope per cell, in degrees |
| **Provider** | NASA / USGS, Shuttle Radar Topography Mission |
| **Licence** | Public domain |
| **Citation** | Farr, T. G. et al. (2007). *The Shuttle Radar Topography Mission*. Reviews of Geophysics, 45, RG2004 |

### WDPA / WDOECM protected-area boundaries

| | |
|---|---|
| **Use** | SGNP and Tungareshwar WLS extents; distance-to-edge in the driver model |
| **Release** | November 2026, India |
| **Provider** | UNEP-WCMC and IUCN, Protected Planet |
| **Licence** | Protected Planet Terms and Conditions — free for non-commercial use with attribution |
| **Citation** | UNEP-WCMC and IUCN (2026). *Protected Planet: The World Database on Protected Areas*. www.protectedplanet.net |

### Geofabrik OpenStreetMap extract — **PENDING**

| | |
|---|---|
| **Use** | Roads and quarrying, for the driver model; NH-48 and the Western Railway, for the connectivity surface |
| **Status** | Downloaded, **not yet joined to the grid** |
| **Provider** | Geofabrik GmbH, derived from OpenStreetMap |
| **Licence** | ODbL 1.0 |
| **Citation** | © OpenStreetMap contributors, available under the Open Database Licence |

This extract is the single largest known gap in the analysis. `/forecast`
shows roads and quarrying as pending drivers rather than estimating them, and
`/corridors` states that the two linear barriers in the gap are absent from
the resistance surface.

---

## 3. Field reports and literature

### Living with Leopards: a two-year report (2023–2025)

> WCS-India and Maharashtra Forest Department (2025). *Living with Leopards: a
> two-year report (2023–2025)*.

Source of all four documented interaction events, their coordinates and
outcomes, the 16 community outreach sessions, the Primary Response Team
figures, and the cub-reunion and rescue-assist counts.

### Leopards in the City

> Surve, N. S., Sathe, V., Athreya, V. et al. (2022). *Leopards in the City:
> The Tale of Sanjay Gandhi National Park and Aarey Milk Colony, Mumbai*.
> Frontiers in Conservation Science, 3:787031.
> https://doi.org/10.3389/fcosc.2022.787031

Source of the leopard-density estimate of 26.34 per 100 km² (± 4.96).

### 2024 leopard population census

> Maharashtra Forest Department and WCS-India (2024). *Leopard population
> estimation, Sanjay Gandhi National Park*.

Source of the figure of 54 adult leopards plus 4 cubs.

### Problem statement

> MITRA × Mumbai Climate Week Hackathon 2027 Guidebook, Problem Statement 5
> (Biodiversity).

Quoted verbatim on `/method`.

---

## 4. Models and software

### MegaDetector v5

| | |
|---|---|
| **Use** | Camera-trap frame classification: animal / person / vehicle / empty |
| **Provider** | Microsoft AI for Good Lab |
| **Licence** | MIT |
| **Cost** | ₹0 |
| **Status** | **Not running here.** Requires PyTorch, which Windows Application Control blocks on this machine. The interface is implemented and the real path sits behind `NETRA_MEGADETECTOR`. |
| **Citation** | Beery, S., Morris, D., Yang, S. (2019). *Efficient pipeline for camera trap image review*. arXiv:1907.06772 |

### EarthRanger

| | |
|---|---|
| **Use** | Referenced as the operations platform a deployment would feed |
| **Provider** | Allen Institute for AI (AI2) |
| **Licence** | Open platform, free for conservation use |
| **Status** | Referenced, not deployed |

### MapLibre GL JS + OpenFreeMap

| | |
|---|---|
| **Use** | Vector basemap under the cell grid |
| **Licence** | MapLibre GL JS: BSD-3-Clause. OpenFreeMap tiles: free, no API key |
| **Tiles** | © OpenStreetMap contributors, ODbL 1.0, via OpenFreeMap |
| **Note** | The app renders its data layers with or without tiles. `scripts/offline-check.mjs` verifies this by blocking the tile host. |

---

## 5. Method references implemented from specification

Because the usual libraries are blocked on the development machine (see
README.md), these were implemented directly from their published definitions:

| Implementation | Specification |
|---|---|
| `pipeline/shapefile_reader.py` | ESRI (1998). *ESRI Shapefile Technical Description*, July 1998; dBASE III+ table format |
| `pipeline/projection.py` | Snyder, J. P. (1987). *Map Projections — A Working Manual*. USGS Professional Paper 1395, ch. 8 |
| `model.ols` (HC3 errors) | MacKinnon, J. G. and White, H. (1985). *Some heteroskedasticity-consistent covariance matrix estimators*. Journal of Econometrics, 29(3) |
| `model.morans_i` | Moran, P. A. P. (1950). *Notes on continuous stochastic phenomena*. Biometrika, 37(1/2), with a permutation null |
| `model.logit_irls` | Iteratively reweighted least squares; McFadden, D. (1974) pseudo-R² |
| `model.roc_auc` | Mann–Whitney rank identity (Hanley and McNeil, 1982) |
| `model.GradientBoosting` | Friedman, J. H. (2001). *Greedy function approximation: a gradient boosting machine*. Annals of Statistics, 29(5) |
| `corridors` least-cost path | Dijkstra, E. W. (1959). *A note on two problems in connexion with graphs*. Numerische Mathematik, 1 |

These are validated against closed-form answers in `tests/test_model.py`.

---

## 6. What is NOT a source

Stated explicitly, because their absence shapes several screens:

| Not held | Would come from | Where this is declared |
|---|---|---|
| Camera-trap presence per cell | Forest Department / WCS-India data-sharing agreement | `/cameras`, `/method` |
| Attack records | RTI application to the Maharashtra Forest Department | `/timeline`, `/method` |
| Ex-gratia compensation records | RTI application to the Maharashtra Forest Department | `/timeline`, `/method` |
| Verified citizen reports | Field deployment of the intake programme | `/reports`, `/method` |
| GPS-collar movement tracks | Research collaboration | `/corridors` |
| Road and quarry layers | The Geofabrik extract, once joined to the grid | `/forecast`, `/corridors` |

No figure anywhere in Aarnya is derived from a dataset in this table. Where one
would be needed, the screen says so.
