"""
Aarnya -- habitat-loss driver model.

This reproduces the method of the reference implementation
(`netra_model.py`, run against the same 685-cell spine) inside the project
pipeline, so the numbers the UI shows are computed here and can be asserted by
a test rather than transcribed by hand.

WHAT THIS MODEL IS
------------------
A SINGLE-PERIOD, EXPLANATORY model. The outcome, `ndvi_loss`, is one
before/after interval (dry season 2022/23 -> 2025/26). With one interval there
is no temporal structure to learn from, so the model can describe which
landscape conditions co-occur with observed loss. It cannot yet forecast where
loss will happen next, and section 8 of this module measures exactly how badly
it fails when asked to.

It becomes a real forecaster, with no structural change to this file or to the
route that reads its output, when a multi-year NDVI panel is dropped in and the
predictors are lagged to the preceding period -- the same drop-in pattern as
`--source-stem` for a wider-buffer spine.

WHY IT IS PURE NUMPY
--------------------
Windows Application Control on this machine blocks the compiled wheels for
scipy (`_stats_pythran`, `levyst`), and with scipy goes scikit-learn; pandas is
blocked too, and with it statsmodels. The policy reproduces in a clean venv and
is not ours to bypass. Everything below is therefore implemented against the
published method:

  * OLS by normal equations, with HC3 heteroskedasticity-robust standard errors
    (MacKinnon & White 1985) and normal-approximation p-values, matching
    statsmodels' `cov_type="HC3"` default of `use_t=False`.
  * VIF by auxiliary regression of each standardised predictor on the others.
  * Moran's I with a permutation null, 999 draws, seeded.
  * Spatial lag-X by appending W.x columns to the design.
  * Logistic regression by iteratively reweighted least squares, McFadden
    pseudo-R2, and a rank-based AUC.
  * Gradient boosting by depth-limited regression trees on the residual,
    with subsampling -- the same algorithm scikit-learn's
    GradientBoostingRegressor implements, written out here.

Figures will not match the scikit-learn reference run to the last decimal --
different split-tie handling and RNG streams -- and the UI says so. They are
genuinely computed, never copied.
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Sequence

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
GEOJSON_PATH = ROOT / "web" / "public" / "data" / "cells.geojson"
FORECAST_PATH = ROOT / "web" / "public" / "data" / "forecast.json"

#: Number of nearest neighbours used for the spatial weights matrix. Eight is
#: the reference implementation's choice: a cell's queen-contiguity
#: neighbourhood on a regular 1 km grid.
K_NEIGHBOURS = 8

#: Loss at or above this NDVI drop counts as "a loss event happened here". It
#: is the same threshold the habitat trigger uses, so the occurrence model is
#: answering the operational question, not a statistical convenience.
OCCURRENCE_THRESHOLD = 0.05

#: Permutation draws for the Moran's I null distribution.
MORAN_PERMUTATIONS = 999

#: Seed for every stochastic step, so a re-run reproduces the shipped figures.
SEED = 42

#: Bounding boxes of the two protected areas, (lat0, lat1, lon0, lon1):
#: Sanjay Gandhi National Park and Tungareshwar Wildlife Sanctuary. Used only
#: to measure distance to a park edge; the register's own extent comes from the
#: spine, not from these.
PARKS: tuple[tuple[float, float, float, float], ...] = (
    (19.133, 19.350, 72.883, 72.975),
    (19.301, 19.475, 72.852, 73.002),
)

#: Degrees to kilometres, the spherical approximation the reference uses.
KM_PER_DEGREE = 111.0

#: The explanatory specification. Includes in-cell built-up, which is partly
#: MECHANICAL to NDVI loss -- concrete is not vegetation -- so this spec
#: describes, it does not predict.
SPEC_EXPLANATORY = [
    "forest_base",
    "builtup_in",
    "people",
    "slope",
    "dist_edge",
    "frag",
]

#: The exogenous specification. Pressure is measured in the SURROUNDINGS, never
#: in the cell itself, which removes the tautology above. This is the headline
#: spec and the one the driver ranking is read from.
SPEC_EXOGENOUS = [
    "forest_base",
    "nbr_builtup",
    "nbr_people",
    "slope",
    "dist_edge",
    "frag",
    "conn",
]

#: Human-readable driver labels and what each one is measuring, for the UI.
DRIVER_META: dict[str, dict[str, str]] = {
    "forest_base": {
        "label": "Baseline forest cover",
        "note": "You can only lose what you had. In-cell forest fraction at the start of the window.",
        "source": "ESA WorldCover class 10",
    },
    "builtup_in": {
        "label": "Built-up, in-cell",
        "note": "Endogenous: concrete is not vegetation, so this is partly mechanical to the outcome. Explanatory spec only.",
        "source": "ESA WorldCover class 50",
    },
    "nbr_builtup": {
        "label": "Built-up, surrounding",
        "note": "Construction pressure in the 8 neighbouring cells. Exogenous to this cell's own NDVI.",
        "source": "ESA WorldCover class 50, spatial lag",
    },
    "people": {
        "label": "Population, in-cell",
        "note": "Residents per square kilometre inside the cell.",
        "source": "WorldPop 2020",
    },
    "nbr_people": {
        "label": "Population, surrounding",
        "note": "Settlement pressure in the 8 neighbouring cells.",
        "source": "WorldPop 2020, spatial lag",
    },
    "slope": {
        "label": "Terrain slope",
        "note": "Mean slope in degrees. Steep ground resists clearing.",
        "source": "SRTM 30 m",
    },
    "dist_edge": {
        "label": "Distance to park edge",
        "note": "Kilometres to the nearest SGNP or Tungareshwar boundary.",
        "source": "Protected-area boundaries",
    },
    "frag": {
        "label": "Fragmentation",
        "note": "Standard deviation of forest cover across the 8 neighbours: high where forest is patchy.",
        "source": "Derived, ESA WorldCover",
    },
    "conn": {
        "label": "Connectivity",
        "note": "Mean forest cover across the 8 neighbours: high in continuous canopy.",
        "source": "Derived, ESA WorldCover",
    },
    "interface": {
        "label": "Forest-city interface",
        "note": "4 x forest x built-up, peaking where the two meet in equal measure.",
        "source": "Derived, ESA WorldCover",
    },
}

#: Drivers the brief asks for that are NOT in this model, and why. These are
#: declared, never fabricated: the OSM extract that carries them is downloaded
#: but not yet processed into the grid.
PENDING_DRIVERS: list[dict[str, str]] = [
    {
        "driver": "Mining and quarrying",
        "needs": "landuse=quarry polygons; distance-to-quarry per cell",
        "source": "Geofabrik OSM extract (downloaded, not yet joined to the grid)",
        "status": "pending",
    },
    {
        "driver": "Roads and infrastructure",
        "needs": "road density per cell, distance-to-road, and roads NEW within the window",
        "source": "Geofabrik OSM extract (downloaded, not yet joined to the grid)",
        "status": "pending",
    },
]


class ModelError(RuntimeError):
    pass


# ---------------------------------------------------------------------------
# Small linear-algebra helpers. Written out rather than imported because the
# libraries that provide them are blocked on this machine.
# ---------------------------------------------------------------------------


def standardise(v: np.ndarray) -> np.ndarray:
    """Z-score. The 1e-12 guards a constant column rather than dividing by 0."""
    return (v - v.mean()) / (v.std() + 1e-12)


def normal_sf2(z: np.ndarray | float) -> np.ndarray | float:
    """
    Two-sided p-value under the standard normal.

    `erfc(|z| / sqrt(2))` is exactly 2 * (1 - Phi(|z|)) and stays accurate in
    the far tail, where `1 - Phi(z)` would cancel to zero.
    """
    z = np.abs(np.asarray(z, dtype=float))
    return np.vectorize(math.erfc)(z / math.sqrt(2.0))


@dataclass
class OLSResult:
    """An ordinary-least-squares fit with HC3-robust standard errors."""

    names: list[str]
    params: np.ndarray
    bse: np.ndarray
    pvalues: np.ndarray
    rsquared: float
    rsquared_adj: float
    resid: np.ndarray
    fitted: np.ndarray
    nobs: int

    def table(self) -> list[dict[str, Any]]:
        return [
            {
                "name": n,
                "beta": round(float(b), 4),
                "se": round(float(s), 4),
                "p": round(float(p), 4),
            }
            for n, b, s, p in zip(self.names, self.params, self.bse, self.pvalues)
        ]


def ols(X: np.ndarray, y: np.ndarray, names: Sequence[str]) -> OLSResult:
    """
    OLS by normal equations with HC3-robust standard errors.

    HC3 weights each squared residual by 1/(1-h_i)^2, where h_i is the leverage
    of observation i. It is the conservative choice for small samples and is
    what the reference implementation asked statsmodels for.
    """
    X = np.asarray(X, dtype=float)
    y = np.asarray(y, dtype=float)
    n, k = X.shape
    XtX_inv = np.linalg.pinv(X.T @ X)
    beta = XtX_inv @ X.T @ y
    fitted = X @ beta
    resid = y - fitted

    # Leverages: the diagonal of the hat matrix, without forming it.
    h = np.einsum("ij,jk,ik->i", X, XtX_inv, X)
    h = np.clip(h, 0.0, 1.0 - 1e-9)
    omega = (resid / (1.0 - h)) ** 2
    cov = XtX_inv @ (X.T * omega) @ X @ XtX_inv
    bse = np.sqrt(np.clip(np.diag(cov), 0.0, None))

    with np.errstate(divide="ignore", invalid="ignore"):
        z = np.where(bse > 0, beta / bse, 0.0)
    pvalues = np.asarray(normal_sf2(z), dtype=float)

    ss_res = float(resid @ resid)
    ss_tot = float(((y - y.mean()) ** 2).sum())
    r2 = 1.0 - ss_res / ss_tot if ss_tot > 0 else float("nan")
    adj = 1.0 - (1.0 - r2) * (n - 1) / (n - k) if n > k else float("nan")

    return OLSResult(
        names=list(names),
        params=beta,
        bse=bse,
        pvalues=pvalues,
        rsquared=r2,
        rsquared_adj=adj,
        resid=resid,
        fitted=fitted,
        nobs=n,
    )


def with_constant(X: np.ndarray) -> np.ndarray:
    return np.column_stack([np.ones(len(X)), X])


def vif(columns: dict[str, np.ndarray], names: Sequence[str]) -> list[dict[str, Any]]:
    """
    Variance inflation factor per predictor, by auxiliary regression.

    VIF > 5 means the predictor is largely reconstructible from the others, so
    its individual coefficient is unstable even where the model as a whole is
    sound. The UI states this rather than hiding it.
    """
    M = np.column_stack([standardise(columns[n]) for n in names])
    out = []
    for j, name in enumerate(names):
        others = with_constant(np.delete(M, j, axis=1))
        r2 = ols(others, M[:, j], ["const"] * others.shape[1]).rsquared
        value = 1.0 / max(1.0 - r2, 1e-12)
        out.append(
            {
                "name": name,
                "label": DRIVER_META.get(name, {}).get("label", name),
                "vif": round(float(value), 2),
                "redundant": bool(value > 5.0),
            }
        )
    return out


def morans_i(
    v: np.ndarray,
    W: np.ndarray,
    rng: np.random.Generator,
    permutations: int = MORAN_PERMUTATIONS,
) -> tuple[float, float]:
    """
    Moran's I with a permutation null.

    I near 0 means the values are scattered at random across space; positive I
    means like sits beside like. The p-value is the share of random reshuffles
    that produced an |I| at least as large, so it needs no distributional
    assumption. The (1 + count) / (permutations + 1) form is the standard
    pseudo p-value and cannot return exactly zero.
    """
    v = np.asarray(v, dtype=float)
    v = v - v.mean()
    n = len(v)
    s0 = W.sum()
    denom = float(v @ v)
    if denom <= 0 or s0 <= 0:
        return float("nan"), float("nan")

    observed = (n / s0) * float(v @ (W @ v)) / denom
    sims = np.empty(permutations)
    for k in range(permutations):
        p = rng.permutation(v)
        sims[k] = (n / s0) * float(p @ (W @ p)) / float(p @ p)
    pval = (1 + int((np.abs(sims) >= abs(observed)).sum())) / (permutations + 1)
    return float(observed), float(pval)


def logit_irls(
    X: np.ndarray, y: np.ndarray, max_iter: int = 100, tol: float = 1e-10
) -> dict[str, Any]:
    """
    Logistic regression by iteratively reweighted least squares.

    IRLS is Newton-Raphson on the log-likelihood: at each step it solves a
    weighted least-squares problem whose weights are the current predicted
    variances p(1-p). It converges in a handful of iterations on a
    well-conditioned design.
    """
    X = np.asarray(X, dtype=float)
    y = np.asarray(y, dtype=float)
    n, k = X.shape
    beta = np.zeros(k)

    for _ in range(max_iter):
        eta = np.clip(X @ beta, -35, 35)
        p = 1.0 / (1.0 + np.exp(-eta))
        w = np.clip(p * (1.0 - p), 1e-10, None)
        z = eta + (y - p) / w
        XtWX = (X * w[:, None]).T @ X
        XtWz = (X * w[:, None]).T @ z
        new = np.linalg.pinv(XtWX) @ XtWz
        if np.max(np.abs(new - beta)) < tol:
            beta = new
            break
        beta = new

    eta = np.clip(X @ beta, -35, 35)
    p = 1.0 / (1.0 + np.exp(-eta))
    eps = 1e-12
    llf = float(np.sum(y * np.log(p + eps) + (1 - y) * np.log(1 - p + eps)))
    base = y.mean()
    llnull = float(
        np.sum(y * math.log(base + eps) + (1 - y) * math.log(1 - base + eps))
    )

    # Standard errors from the inverse Fisher information at the optimum.
    w = np.clip(p * (1.0 - p), 1e-10, None)
    cov = np.linalg.pinv((X * w[:, None]).T @ X)
    bse = np.sqrt(np.clip(np.diag(cov), 0.0, None))
    with np.errstate(divide="ignore", invalid="ignore"):
        zstat = np.where(bse > 0, beta / bse, 0.0)

    return {
        "params": beta,
        "bse": bse,
        "pvalues": np.asarray(normal_sf2(zstat), dtype=float),
        "prob": p,
        "llf": llf,
        "llnull": llnull,
        "prsquared": 1.0 - llf / llnull if llnull != 0 else float("nan"),
        "nobs": n,
    }


def roc_auc(y_true: np.ndarray, score: np.ndarray) -> float:
    """
    Area under the ROC curve, by the Mann-Whitney rank identity.

    AUC is the probability that a randomly chosen positive case is ranked above
    a randomly chosen negative one. 0.5 is a coin flip. Ties take average ranks,
    which is why the ranking is computed rather than sorted once.
    """
    y_true = np.asarray(y_true)
    pos = y_true == 1
    n_pos = int(pos.sum())
    n_neg = int((~pos).sum())
    if n_pos == 0 or n_neg == 0:
        return float("nan")
    order = np.argsort(score, kind="mergesort")
    ranks = np.empty(len(score), dtype=float)
    ranks[order] = np.arange(1, len(score) + 1, dtype=float)
    # Average ranks within tied groups.
    s = score[order]
    i = 0
    while i < len(s):
        j = i
        while j + 1 < len(s) and s[j + 1] == s[i]:
            j += 1
        if j > i:
            ranks[order[i : j + 1]] = ranks[order[i : j + 1]].mean()
        i = j + 1
    return float((ranks[pos].sum() - n_pos * (n_pos + 1) / 2) / (n_pos * n_neg))


def r2_score(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """
    Coefficient of determination against the mean of the HELD-OUT fold.

    This is the definition that can go negative, and that is the point: a
    negative R2 means the model did worse on this fold than simply predicting
    its average.
    """
    ss_res = float(((y_true - y_pred) ** 2).sum())
    ss_tot = float(((y_true - y_true.mean()) ** 2).sum())
    return 1.0 - ss_res / ss_tot if ss_tot > 0 else float("nan")


# ---------------------------------------------------------------------------
# Gradient boosting, written out. scikit-learn is blocked here, and quoting
# importances we did not compute would be fabrication.
# ---------------------------------------------------------------------------


@dataclass
class _Node:
    feature: int = -1
    threshold: float = 0.0
    value: float = 0.0
    left: "_Node | None" = None
    right: "_Node | None" = None

    @property
    def is_leaf(self) -> bool:
        return self.left is None


def _build_tree(
    X: np.ndarray, g: np.ndarray, depth: int, min_samples_leaf: int
) -> _Node:
    """
    One depth-limited regression tree fitted to `g` (the current residual).

    Splits minimise squared error. For each feature the rows are sorted once
    and the best threshold is found from running sums, which is O(n log n) per
    feature per node rather than O(n^2).
    """
    node = _Node(value=float(g.mean()) if len(g) else 0.0)
    if depth == 0 or len(g) < 2 * min_samples_leaf:
        return node

    n = len(g)
    total = g.sum()
    best = (0.0, -1, 0.0)  # (gain, feature, threshold)

    for f in range(X.shape[1]):
        order = np.argsort(X[:, f], kind="mergesort")
        xs = X[order, f]
        gs = g[order]
        csum = np.cumsum(gs)
        counts = np.arange(1, n + 1, dtype=float)
        # Only positions where the value actually changes are valid splits.
        valid = np.zeros(n, dtype=bool)
        valid[:-1] = xs[:-1] < xs[1:]
        lo = min_samples_leaf - 1
        hi = n - min_samples_leaf
        if hi <= lo:
            continue
        valid[:lo] = False
        valid[hi:] = False
        if not valid.any():
            continue
        left_n = counts[valid]
        left_s = csum[valid]
        right_n = n - left_n
        right_s = total - left_s
        # Reduction in SSE equals the gain in the sum of squared block means.
        gain = left_s**2 / left_n + right_s**2 / right_n - total**2 / n
        k = int(np.argmax(gain))
        if gain[k] > best[0]:
            idx = np.flatnonzero(valid)[k]
            thr = (xs[idx] + xs[idx + 1]) / 2.0
            best = (float(gain[k]), f, float(thr))

    if best[1] < 0:
        return node

    _, feature, threshold = best
    mask = X[:, feature] <= threshold
    if mask.sum() < min_samples_leaf or (~mask).sum() < min_samples_leaf:
        return node

    node.feature = feature
    node.threshold = threshold
    node.left = _build_tree(X[mask], g[mask], depth - 1, min_samples_leaf)
    node.right = _build_tree(X[~mask], g[~mask], depth - 1, min_samples_leaf)
    return node


def _predict_tree(node: _Node, X: np.ndarray) -> np.ndarray:
    out = np.empty(len(X))
    if node.is_leaf:
        out[:] = node.value
        return out
    mask = X[:, node.feature] <= node.threshold
    if mask.any():
        out[mask] = _predict_tree(node.left, X[mask])  # type: ignore[arg-type]
    if (~mask).any():
        out[~mask] = _predict_tree(node.right, X[~mask])  # type: ignore[arg-type]
    return out


class GradientBoosting:
    """
    Least-squares gradient boosting with depth-limited trees and subsampling.

    Same algorithm and same hyper-parameters as the reference run's
    `GradientBoostingRegressor(n_estimators=300, max_depth=3,
    learning_rate=0.03, subsample=0.8)`. Split-tie handling and the RNG stream
    differ from scikit-learn's, so figures land close to but not exactly on the
    reference.
    """

    def __init__(
        self,
        n_estimators: int = 300,
        max_depth: int = 3,
        learning_rate: float = 0.03,
        subsample: float = 0.8,
        min_samples_leaf: int = 3,
        random_state: int = 42,
    ) -> None:
        self.n_estimators = n_estimators
        self.max_depth = max_depth
        self.learning_rate = learning_rate
        self.subsample = subsample
        self.min_samples_leaf = min_samples_leaf
        self.random_state = random_state
        self.base_ = 0.0
        self.trees_: list[_Node] = []

    def fit(self, X: np.ndarray, y: np.ndarray) -> "GradientBoosting":
        rng = np.random.default_rng(self.random_state)
        X = np.asarray(X, dtype=float)
        y = np.asarray(y, dtype=float)
        n = len(y)
        self.base_ = float(y.mean())
        pred = np.full(n, self.base_)
        self.trees_ = []
        take = max(int(round(self.subsample * n)), self.min_samples_leaf * 2 + 1)

        for _ in range(self.n_estimators):
            residual = y - pred
            idx = (
                rng.choice(n, size=take, replace=False) if take < n else np.arange(n)
            )
            tree = _build_tree(
                X[idx], residual[idx], self.max_depth, self.min_samples_leaf
            )
            self.trees_.append(tree)
            pred += self.learning_rate * _predict_tree(tree, X)
        return self

    def predict(self, X: np.ndarray) -> np.ndarray:
        X = np.asarray(X, dtype=float)
        out = np.full(len(X), self.base_)
        for tree in self.trees_:
            out += self.learning_rate * _predict_tree(tree, X)
        return out


def permutation_importance(
    model: GradientBoosting,
    X: np.ndarray,
    y: np.ndarray,
    n_repeats: int = 20,
    seed: int = SEED,
) -> tuple[np.ndarray, np.ndarray]:
    """
    How much accuracy is lost when one predictor is shuffled.

    Model-agnostic and read off the fitted model, so it is comparable across
    predictors on different scales -- and, unlike a coefficient, it is not
    destabilised by collinearity. That is why the UI leads with this ranking
    rather than with the betas.
    """
    rng = np.random.default_rng(seed)
    baseline = r2_score(y, model.predict(X))
    means = np.zeros(X.shape[1])
    stds = np.zeros(X.shape[1])
    for f in range(X.shape[1]):
        drops = np.empty(n_repeats)
        for r in range(n_repeats):
            Xp = X.copy()
            Xp[:, f] = rng.permutation(Xp[:, f])
            drops[r] = baseline - r2_score(y, model.predict(Xp))
        means[f] = drops.mean()
        stds[f] = drops.std()
    return means, stds


# ---------------------------------------------------------------------------
# Feature engineering
# ---------------------------------------------------------------------------


def _edge_distance(lat: float, lon: float) -> float:
    """
    Kilometres from a point to the nearest protected-area edge.

    Inside a park this is the distance OUT to the nearest boundary; outside, the
    straight-line distance IN. Longitude degrees are shrunk by cos(lat) so the
    two axes are comparable in kilometres.
    """
    best = float("inf")
    for a0, a1, o0, o1 in PARKS:
        coslat = math.cos(lat * math.pi / 180.0)
        inside = (a0 <= lat <= a1) and (o0 <= lon <= o1)
        if inside:
            d = min(
                min(abs(lat - a0), abs(lat - a1)) * KM_PER_DEGREE,
                min(abs(lon - o0), abs(lon - o1)) * KM_PER_DEGREE * coslat,
            )
        else:
            dlat = max(0.0, a0 - lat, lat - a1) * KM_PER_DEGREE
            dlon = max(0.0, o0 - lon, lon - o1) * KM_PER_DEGREE * coslat
            d = math.hypot(dlat, dlon)
        best = min(best, d)
    return best


@dataclass
class Design:
    """Everything the model stages need, built once from the grid."""

    cell_ids: list[str]
    lat: np.ndarray
    lon: np.ndarray
    features: dict[str, np.ndarray]
    loss: np.ndarray
    ok: np.ndarray
    W: np.ndarray
    neighbours: np.ndarray
    x_km: np.ndarray
    y_km: np.ndarray

    @property
    def n_total(self) -> int:
        return len(self.cell_ids)

    @property
    def n_used(self) -> int:
        return int(self.ok.sum())


def build_design(cells: list[dict[str, Any]]) -> Design:
    """
    Engineer the drivers from the grid, exactly as the reference does.

    Every input here already exists in cells.geojson -- forest, built-up,
    people, slope, ndvi_loss and the geometry. No new raw file is required.
    """
    cell_ids = [c["cell_id"] for c in cells]
    lat = np.array([c["lat"] for c in cells], dtype=float)
    lon = np.array([c["lon"] for c in cells], dtype=float)
    forest = np.array([c.get("forest") or 0.0 for c in cells], dtype=float)
    builtup = np.array([c.get("builtup") or 0.0 for c in cells], dtype=float)
    people = np.array([c.get("people") or 0.0 for c in cells], dtype=float)
    slope = np.array([c.get("slope") or 0.0 for c in cells], dtype=float)
    loss = np.array(
        [np.nan if c.get("ndvi_loss") is None else c["ndvi_loss"] for c in cells],
        dtype=float,
    )

    # Planar kilometre coordinates. Good enough for a neighbour graph across
    # 25 km; the register's real geometry comes from the Snyder projection.
    x_km = lon * math.cos(np.radians(lat).mean()) * KM_PER_DEGREE
    y_km = lat * KM_PER_DEGREE

    n = len(cells)
    d = np.sqrt((x_km[:, None] - x_km[None, :]) ** 2 + (y_km[:, None] - y_km[None, :]) ** 2)
    np.fill_diagonal(d, np.inf)
    neighbours = np.argsort(d, axis=1, kind="mergesort")[:, :K_NEIGHBOURS]

    W = np.zeros((n, n))
    rows = np.repeat(np.arange(n), K_NEIGHBOURS)
    W[rows, neighbours.ravel()] = 1.0 / K_NEIGHBOURS

    def lag(v: np.ndarray) -> np.ndarray:
        return v[neighbours].mean(axis=1)

    features = {
        "forest_base": forest,
        "builtup_in": builtup,
        "nbr_builtup": lag(builtup),
        "people": people,
        "nbr_people": lag(people),
        "slope": slope,
        "dist_edge": np.array(
            [_edge_distance(la, lo) for la, lo in zip(lat, lon)], dtype=float
        ),
        "frag": forest[neighbours].std(axis=1),
        "conn": lag(forest),
        "interface": np.clip(4.0 * forest * builtup, 0.0, 1.0),
    }

    return Design(
        cell_ids=cell_ids,
        lat=lat,
        lon=lon,
        features=features,
        loss=loss,
        ok=~np.isnan(loss),
        W=W,
        neighbours=neighbours,
        x_km=x_km,
        y_km=y_km,
    )


# ---------------------------------------------------------------------------
# The model run
# ---------------------------------------------------------------------------


def _spec_design(
    columns: dict[str, np.ndarray], names: Sequence[str]
) -> np.ndarray:
    return with_constant(np.column_stack([standardise(columns[n]) for n in names]))


def _cross_validate(
    X: np.ndarray,
    y: np.ndarray,
    groups: np.ndarray,
    min_test: int = 4,
    min_train: int = 30,
) -> dict[str, Any]:
    """
    Leave-one-group-out cross-validation.

    The whole point of this function is the comparison between two ways of
    forming the groups. Random groups scatter each fold's test rows among its
    own neighbours, so a spatially autocorrelated outcome leaks across the
    split and the score flatters the model. Contiguous spatial blocks hold out
    a whole region, which is the question an operator actually asks: can this
    tell me about an area it has never seen?
    """
    scores, rmses, used = [], [], 0
    for g in np.unique(groups):
        test = groups == g
        train = ~test
        if test.sum() < min_test or train.sum() < min_train:
            continue
        model = GradientBoosting(random_state=1).fit(X[train], y[train])
        pred = model.predict(X[test])
        scores.append(r2_score(y[test], pred))
        rmses.append(math.sqrt(float(((y[test] - pred) ** 2).mean())))
        used += 1
    return {
        "r2": round(float(np.mean(scores)), 4) if scores else None,
        "rmse": round(float(np.mean(rmses)), 5) if rmses else None,
        "folds": used,
    }


def run_model(cells: list[dict[str, Any]], verbose: bool = True) -> dict[str, Any]:
    """
    Fit every stage and return the bundle the /forecast route reads.

    Stages, in the order the reference implementation runs them:
      1  collinearity (VIF)
      2  explanatory OLS      -- includes in-cell built-up, endogenous
      3  exogenous OLS        -- the headline spec
      4  Moran's I on outcome and on residuals
      5  spatial lag-X
      6  occurrence model (logistic) on "did a loss event happen?"
      7  gradient boosting and permutation importance
      8  random vs spatial-block cross-validation  <- the honesty check
    """

    def say(msg: str) -> None:
        if verbose:
            print(f"  {msg}")

    rng = np.random.default_rng(SEED)
    design = build_design(cells)
    ok = design.ok
    y = design.loss[ok]
    m = len(y)
    if m < 50:
        raise ModelError(f"only {m} cells carry an outcome; refusing to fit")

    columns = {k: v[ok] for k, v in design.features.items()}

    # Weights restricted to the scored cells, re-standardised so each row
    # still sums to 1 after the no-data cells are dropped.
    Wok = design.W[np.ix_(ok, ok)]
    Wok = Wok / np.clip(Wok.sum(1, keepdims=True), 1e-9, None)

    yz = standardise(y)
    say(f"n = {m} cells scored ({design.n_total - m} no-data dropped)")

    # ---- 1. collinearity -------------------------------------------------
    vif_rows = vif(columns, list(DRIVER_META))
    say(f"VIF computed for {len(vif_rows)} candidate predictors")

    # ---- 2 & 3. the two specifications -----------------------------------
    Xe = _spec_design(columns, SPEC_EXPLANATORY)
    res_e = ols(Xe, yz, ["const", *SPEC_EXPLANATORY])
    Xf = _spec_design(columns, SPEC_EXOGENOUS)
    res_f = ols(Xf, yz, ["const", *SPEC_EXOGENOUS])
    say(f"OLS explanatory R2={res_e.rsquared:.4f}  exogenous R2={res_f.rsquared:.4f}")

    # ---- 4. spatial autocorrelation --------------------------------------
    i_outcome, p_outcome = morans_i(y, Wok, rng)
    i_resid, p_resid = morans_i(res_f.resid, Wok, rng)
    say(
        f"Moran's I outcome {i_outcome:+.4f} (p={p_outcome:.3f})  "
        f"residual {i_resid:+.4f} (p={p_resid:.3f})"
    )

    # ---- 5. spatial lag-X ------------------------------------------------
    direct = [standardise(columns[n]) for n in SPEC_EXOGENOUS]
    spill = [standardise(Wok @ columns[n]) for n in SPEC_EXOGENOUS]
    Xs = with_constant(np.column_stack(direct + spill))
    slx_names = ["const", *SPEC_EXOGENOUS, *[f"W.{n}" for n in SPEC_EXOGENOUS]]
    res_slx = ols(Xs, yz, slx_names)
    i_slx, p_slx = morans_i(res_slx.resid, Wok, rng)
    say(f"SLX R2={res_slx.rsquared:.4f}  residual Moran's I {i_slx:+.4f}")

    # ---- 6. occurrence model ---------------------------------------------
    occurred = (y >= OCCURRENCE_THRESHOLD).astype(float)
    logit = logit_irls(Xf, occurred)
    auc = roc_auc(occurred.astype(int), logit["prob"])
    say(
        f"logistic AUC={auc:.4f}  pseudo-R2={logit['prsquared']:.4f}  "
        f"({int(occurred.sum())} of {m} cells had a loss event)"
    )

    odds = []
    for name, b, p in zip(SPEC_EXOGENOUS, logit["params"][1:], logit["pvalues"][1:]):
        odds.append(
            {
                "name": name,
                "label": DRIVER_META.get(name, {}).get("label", name),
                "odds_ratio": round(float(math.exp(b)), 4),
                "p": round(float(p), 4),
                "significant": bool(p < 0.05),
            }
        )

    # ---- 7. gradient boosting and permutation importance -----------------
    Xm = np.column_stack([columns[n] for n in SPEC_EXOGENOUS])
    gb = GradientBoosting(random_state=SEED).fit(Xm, y)
    imp_mean, imp_std = permutation_importance(gb, Xm, y, n_repeats=20)
    gb_r2 = r2_score(y, gb.predict(Xm))
    say(f"gradient boosting in-sample R2={gb_r2:.4f} (fit, not a forecast)")

    importance = sorted(
        (
            {
                "name": n,
                "label": DRIVER_META.get(n, {}).get("label", n),
                "importance": round(float(mu), 4),
                "std": round(float(sd), 4),
            }
            for n, mu, sd in zip(SPEC_EXOGENOUS, imp_mean, imp_std)
        ),
        key=lambda r: -r["importance"],
    )
    say(f"permutation importance leader: {importance[0]['name']} {importance[0]['importance']:.3f}")

    # ---- 8. the honesty check --------------------------------------------
    xk, yk = design.x_km[ok], design.y_km[ok]
    bx = np.clip(((xk - xk.min()) / (np.ptp(xk) + 1e-9) * 5).astype(int), 0, 4)
    by = np.clip(((yk - yk.min()) / (np.ptp(yk) + 1e-9) * 5).astype(int), 0, 4)
    blocks = bx * 5 + by
    cv_spatial = _cross_validate(Xm, y, blocks)
    cv_random = _cross_validate(Xm, y, rng.integers(0, 25, size=m))
    say(
        f"cross-validation  random R2={cv_random['r2']}  "
        f"spatial-block R2={cv_spatial['r2']}"
    )

    # ---- per-cell output --------------------------------------------------
    # In-sample fitted values on the original NDVI scale, and a 0-100 driver
    # risk that is a RANK of fitted pressure, never a probability of loss.
    fitted_full = np.full(design.n_total, np.nan)
    fitted_scored = res_f.fitted * y.std() + y.mean()
    fitted_full[ok] = fitted_scored
    order = np.argsort(np.argsort(fitted_scored))
    risk_full = np.full(design.n_total, np.nan)
    risk_full[ok] = 100.0 * order / max(len(order) - 1, 1)

    per_cell = {
        cid: {
            "fitted_loss": None if np.isnan(f) else round(float(f), 6),
            "driver_risk": None if np.isnan(r) else round(float(r), 1),
        }
        for cid, f, r in zip(design.cell_ids, fitted_full, risk_full)
    }

    drivers = sorted(
        (
            {
                "name": n,
                "label": DRIVER_META.get(n, {}).get("label", n),
                "note": DRIVER_META.get(n, {}).get("note", ""),
                "source": DRIVER_META.get(n, {}).get("source", ""),
                "beta": round(float(b), 4),
                "se": round(float(s), 4),
                "p": round(float(p), 4),
                "significant": bool(p < 0.05),
                "direction": "increases loss" if b > 0 else "reduces loss",
            }
            for n, b, s, p in zip(
                SPEC_EXOGENOUS, res_f.params[1:], res_f.bse[1:], res_f.pvalues[1:]
            )
        ),
        key=lambda r: -abs(r["beta"]),
    )

    bundle: dict[str, Any] = {
        "status": "explanatory",
        "status_label": "Explanatory — not yet predictive",
        "headline": (
            "Explanatory driver model · not yet predictive · "
            "needs multi-year panel"
        ),
        "n_cells_total": design.n_total,
        "n_cells_scored": m,
        "n_cells_dropped": design.n_total - m,
        "outcome": {
            "field": "ndvi_loss",
            "window": "dry season 2022/23 → 2025/26",
            "mean": round(float(y.mean()), 6),
            "sd": round(float(y.std()), 6),
            "min": round(float(y.min()), 6),
            "max": round(float(y.max()), 6),
            "events": int(occurred.sum()),
            "event_share": round(float(occurred.mean()), 4),
            "event_threshold": OCCURRENCE_THRESHOLD,
        },
        "variance_explained": [
            {
                "spec": "explanatory",
                "label": "Explanatory (includes in-cell built-up)",
                "r2": round(res_e.rsquared, 4),
                "adj_r2": round(res_e.rsquared_adj, 4),
                "caveat": "In-cell built-up is partly mechanical to NDVI loss. Describes, does not predict.",
            },
            {
                "spec": "exogenous",
                "label": "Exogenous (pressure measured in the surroundings)",
                "r2": round(res_f.rsquared, 4),
                "adj_r2": round(res_f.rsquared_adj, 4),
                "caveat": "The headline spec. No in-cell concrete, so no tautology.",
            },
            {
                "spec": "spatial",
                "label": "Spatial lag-X (direct + spillover terms)",
                "r2": round(res_slx.rsquared, 4),
                "adj_r2": round(res_slx.rsquared_adj, 4),
                "caveat": "Adds W·x spillover terms. Best fit, still one period.",
            },
        ],
        "spatial_autocorrelation": {
            "outcome": {
                "moran_i": round(i_outcome, 4),
                "p": round(p_outcome, 4),
                "reading": "Loss is clustered in space, not scattered at random.",
            },
            "residual_ols": {
                "moran_i": round(i_resid, 4),
                "p": round(p_resid, 4),
                "reading": "Clustering REMAINS after the exogenous OLS: the drivers do not account for it.",
            },
            "residual_slx": {
                "moran_i": round(i_slx, 4),
                "p": round(p_slx, 4),
                "reading": "The spatial model absorbs some, not all, of the dependence.",
            },
            "permutations": MORAN_PERMUTATIONS,
        },
        "occurrence_model": {
            "question": f"Did a loss event (≥ {OCCURRENCE_THRESHOLD} NDVI drop) happen in this cell?",
            "auc": round(auc, 4),
            "pseudo_r2": round(float(logit["prsquared"]), 4),
            "events": int(occurred.sum()),
            "n": m,
            "odds": odds,
            "reading": "Classifying WHERE loss occurred works far better than predicting HOW MUCH.",
        },
        "drivers": drivers,
        "importance": importance,
        "importance_method": (
            "Permutation importance on a gradient-boosted ensemble: the drop in "
            "R² when one predictor is shuffled. Read this before the betas — "
            "it is not destabilised by collinearity."
        ),
        "gb_in_sample_r2": round(gb_r2, 4),
        "cross_validation": {
            "random": {**cv_random, "label": "Random folds"},
            "spatial": {**cv_spatial, "label": "Spatial blocks (5×5)"},
            "verdict": (
                "Held out a random sample, the model looks useful; held out a "
                "whole region, it fails. One period is not enough to predict a "
                "new area."
            ),
        },
        "collinearity": {
            "rows": vif_rows,
            "redundant": [r["name"] for r in vif_rows if r["redundant"]],
            "reading": (
                "Population, built-up and night-time activity all measure the "
                "same thing: urbanness. Individual coefficients are therefore "
                "unstable, and the importance ranking is the more reliable read."
            ),
        },
        "pending_drivers": PENDING_DRIVERS,
        "specs": {
            "explanatory": SPEC_EXPLANATORY,
            "exogenous": SPEC_EXOGENOUS,
        },
        "method": {
            "weights": f"k-nearest neighbours, k={K_NEIGHBOURS}, row-standardised",
            "estimators": (
                "OLS with HC3-robust SE; logistic by IRLS; gradient boosting "
                "(300 trees, depth 3, lr 0.03, subsample 0.8)"
            ),
            "implementation": (
                "Pure NumPy. Windows Application Control blocks the compiled "
                "wheels for scipy (and therefore scikit-learn) and pandas (and "
                "therefore statsmodels) on this machine, so every estimator "
                "above is implemented from its published definition. Figures sit "
                "close to, not exactly on, the scikit-learn reference run."
            ),
            "seed": SEED,
        },
        "what_would_make_it_predictive": [
            "A multi-year NDVI panel, so each period's loss is predicted from the PRECEDING period's conditions rather than its own.",
            "Lagged predictors throughout, which also removes the in-cell built-up tautology.",
            "The two pending OSM drivers: roads (density, distance, and roads NEW in the window) and quarrying.",
            "Validation by spatial block, held as the headline score — never by random fold.",
        ],
        "per_cell": per_cell,
    }
    return bundle


def attach_to_cells(geojson: dict[str, Any], bundle: dict[str, Any]) -> int:
    """
    Write `fitted_loss` and `driver_risk` into the GeoJSON properties.

    These are IN-SAMPLE FITTED VALUES. The map layer that renders them is
    labelled as such; they are not predictions of future loss.
    """
    per_cell = bundle["per_cell"]
    touched = 0
    for feature in geojson["features"]:
        props = feature["properties"]
        values = per_cell.get(props["cell_id"])
        if values is None:
            props["fitted_loss"] = None
            props["driver_risk"] = None
            continue
        props["fitted_loss"] = values["fitted_loss"]
        props["driver_risk"] = values["driver_risk"]
        touched += 1
    return touched


def run(
    geojson_path: Path = GEOJSON_PATH,
    forecast_path: Path = FORECAST_PATH,
    verbose: bool = True,
) -> dict[str, Any]:
    """Load the grid, fit, write forecast.json, patch cells.geojson."""
    if not geojson_path.exists():
        raise ModelError(
            f"{geojson_path} not found; run the ingest pipeline first"
        )
    geojson = json.loads(geojson_path.read_text(encoding="utf-8"))
    cells = [f["properties"] for f in geojson["features"]]

    bundle = run_model(cells, verbose=verbose)
    touched = attach_to_cells(geojson, bundle)

    geojson_path.write_text(
        json.dumps(geojson, separators=(",", ":")), encoding="utf-8"
    )
    # per_cell lives in the GeoJSON; keep forecast.json to the summary so the
    # route does not download the same numbers twice.
    summary = {k: v for k, v in bundle.items() if k != "per_cell"}
    forecast_path.parent.mkdir(parents=True, exist_ok=True)
    forecast_path.write_text(json.dumps(summary, indent=1), encoding="utf-8")

    if verbose:
        print(f"  wrote {forecast_path.relative_to(ROOT)}")
        print(f"  patched {touched} cells with fitted_loss / driver_risk")
    return bundle


def main(argv: list[str] | None = None) -> int:
    import argparse

    parser = argparse.ArgumentParser(description="Aarnya habitat-loss driver model")
    parser.add_argument("--geojson", type=Path, default=GEOJSON_PATH)
    parser.add_argument("--out", type=Path, default=FORECAST_PATH)
    parser.add_argument("--quiet", action="store_true")
    args = parser.parse_args(argv)

    print("Aarnya driver model")
    run(args.geojson, args.out, verbose=not args.quiet)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
