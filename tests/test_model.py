"""
Tests for the habitat-loss driver model.

Two jobs here.

1. Assert that the estimators written from scratch in `pipeline/model.py` --
   OLS with HC3 errors, logistic by IRLS, Moran's I, AUC, gradient boosting --
   are correct, by checking them against closed-form answers on data whose
   result is known in advance. The usual libraries are blocked on this machine
   (see the module docstring), so nothing else is vouching for them.

2. Assert the shipped figures against FORECAST_BASELINE, so the numbers the
   /forecast route publishes cannot drift silently.

The second group reads `forecast.json` rather than refitting: the full model
takes a couple of minutes, and the file is what the app actually serves.

Run:  python -m pytest tests -q
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))

np = pytest.importorskip("numpy")

import ingest  # noqa: E402
import model  # noqa: E402

FORECAST = ROOT / "web" / "public" / "data" / "forecast.json"
GEOJSON = ROOT / "web" / "public" / "data" / "cells.geojson"


@pytest.fixture(scope="session")
def bundle() -> dict:
    if not FORECAST.exists():
        pytest.skip("run the pipeline first: python -m pipeline.ingest")
    return json.loads(FORECAST.read_text(encoding="utf-8"))


@pytest.fixture(scope="session")
def features() -> list[dict]:
    if not GEOJSON.exists():
        pytest.skip("run the pipeline first: python -m pipeline.ingest")
    data = json.loads(GEOJSON.read_text(encoding="utf-8"))
    return data["features"]


# ---------------------------------------------------------------------------
# The estimators, against answers known in closed form.
# ---------------------------------------------------------------------------


def test_ols_recovers_a_known_linear_relationship() -> None:
    """y = 3 + 2*x1 - 1*x2 exactly: OLS must return those coefficients."""
    rng = np.random.default_rng(0)
    x1 = rng.normal(size=400)
    x2 = rng.normal(size=400)
    y = 3.0 + 2.0 * x1 - 1.0 * x2

    res = model.ols(
        model.with_constant(np.column_stack([x1, x2])), y, ["const", "x1", "x2"]
    )
    assert res.params == pytest.approx([3.0, 2.0, -1.0], abs=1e-9)
    # A noiseless fit explains everything.
    assert res.rsquared == pytest.approx(1.0, abs=1e-12)


def test_ols_r2_matches_the_squared_correlation_in_simple_regression() -> None:
    """
    With one predictor, R-squared is exactly the squared Pearson correlation.

    An independent identity, so it catches an error in the R-squared
    bookkeeping that the noiseless test above would not.
    """
    rng = np.random.default_rng(7)
    x = rng.normal(size=300)
    y = 0.4 * x + rng.normal(size=300)

    res = model.ols(model.with_constant(x[:, None]), y, ["const", "x"])
    r = np.corrcoef(x, y)[0, 1]
    assert res.rsquared == pytest.approx(r**2, abs=1e-12)


def test_hc3_errors_are_larger_than_classical_under_heteroskedasticity() -> None:
    """
    HC3 exists to stop understating uncertainty when the noise fans out.

    Build data whose error variance grows with x, then check the robust
    standard error exceeds the classical one it is correcting.
    """
    rng = np.random.default_rng(3)
    n = 500
    x = rng.uniform(0, 5, size=n)
    y = 1.0 + 0.5 * x + rng.normal(size=n) * (0.2 + x)

    X = model.with_constant(x[:, None])
    res = model.ols(X, y, ["const", "x"])

    # Classical OLS standard error, sigma^2 (X'X)^-1.
    dof = n - X.shape[1]
    sigma2 = float(res.resid @ res.resid) / dof
    classical = math.sqrt(sigma2 * np.linalg.pinv(X.T @ X)[1, 1])

    assert res.bse[1] > classical


def test_vif_is_one_for_independent_predictors_and_large_for_a_copy() -> None:
    rng = np.random.default_rng(11)
    cols = {
        "a": rng.normal(size=500),
        "b": rng.normal(size=500),
    }
    cols["c"] = cols["a"] + 0.01 * rng.normal(size=500)  # near-duplicate of a

    rows = {r["name"]: r for r in model.vif(cols, ["a", "b", "c"])}
    assert rows["b"]["vif"] == pytest.approx(1.0, abs=0.1)
    assert not rows["b"]["redundant"]
    assert rows["a"]["vif"] > 5 and rows["a"]["redundant"]
    assert rows["c"]["vif"] > 5 and rows["c"]["redundant"]


def test_morans_i_separates_a_gradient_from_noise() -> None:
    """
    On a smooth spatial gradient, neighbouring values are alike: I is strongly
    positive and the permutation test rejects. On white noise it is not.
    """
    side = 12
    n = side * side
    xs, ys = np.meshgrid(np.arange(side), np.arange(side))
    xs, ys = xs.ravel().astype(float), ys.ravel().astype(float)

    d = np.sqrt((xs[:, None] - xs) ** 2 + (ys[:, None] - ys) ** 2)
    np.fill_diagonal(d, np.inf)
    nbr = np.argsort(d, axis=1, kind="mergesort")[:, :4]
    W = np.zeros((n, n))
    W[np.repeat(np.arange(n), 4), nbr.ravel()] = 0.25

    rng = np.random.default_rng(5)
    gradient = xs + ys
    i_grad, p_grad = model.morans_i(gradient, W, rng, permutations=199)
    assert i_grad > 0.8
    assert p_grad <= 0.01

    i_noise, p_noise = model.morans_i(
        rng.normal(size=n), W, rng, permutations=199
    )
    assert abs(i_noise) < 0.25
    assert p_noise > 0.05


def test_logit_irls_recovers_known_coefficients() -> None:
    """Simulate from a logistic model and check the fit lands on its truth."""
    rng = np.random.default_rng(13)
    n = 4000
    x1 = rng.normal(size=n)
    x2 = rng.normal(size=n)
    eta = -0.5 + 1.5 * x1 - 0.8 * x2
    y = (rng.uniform(size=n) < 1 / (1 + np.exp(-eta))).astype(float)

    fit = model.logit_irls(model.with_constant(np.column_stack([x1, x2])), y)
    assert fit["params"] == pytest.approx([-0.5, 1.5, -0.8], abs=0.12)
    # A model with real signal beats the intercept-only null.
    assert fit["llf"] > fit["llnull"]
    assert 0.0 < fit["prsquared"] < 1.0


def test_auc_is_half_for_noise_and_one_for_a_perfect_ranking() -> None:
    y = np.array([0, 0, 0, 1, 1, 1])
    assert model.roc_auc(y, np.array([0.1, 0.2, 0.3, 0.7, 0.8, 0.9])) == 1.0
    assert model.roc_auc(y, np.array([0.9, 0.8, 0.7, 0.3, 0.2, 0.1])) == 0.0
    # All-tied scores carry no information at all.
    assert model.roc_auc(y, np.full(6, 0.5)) == pytest.approx(0.5)


def test_r2_goes_negative_when_a_prediction_is_worse_than_the_mean() -> None:
    """
    This is the behaviour the whole spatial-CV finding rests on, so assert it
    directly rather than trusting it.
    """
    y = np.array([1.0, 2.0, 3.0, 4.0])
    assert model.r2_score(y, np.full(4, y.mean())) == pytest.approx(0.0)
    assert model.r2_score(y, np.full(4, 100.0)) < 0


def test_gradient_boosting_learns_a_nonlinear_step() -> None:
    """
    A step function no linear model can fit. Boosted trees should, and the
    permutation importance should name the predictor that actually matters.
    """
    rng = np.random.default_rng(17)
    n = 400
    x1 = rng.uniform(-1, 1, size=n)
    x2 = rng.uniform(-1, 1, size=n)  # pure noise
    y = np.where(x1 > 0, 1.0, -1.0) + 0.05 * rng.normal(size=n)

    X = np.column_stack([x1, x2])
    gb = model.GradientBoosting(n_estimators=200, random_state=0).fit(X, y)
    assert model.r2_score(y, gb.predict(X)) > 0.9

    means, _ = model.permutation_importance(gb, X, y, n_repeats=5)
    assert means[0] > means[1]
    assert means[0] > 0.5


# ---------------------------------------------------------------------------
# Feature engineering
# ---------------------------------------------------------------------------


def test_edge_distance_is_zero_on_a_boundary_and_grows_outside() -> None:
    lat0, lat1, lon0, lon1 = model.PARKS[0]
    on_edge = model._edge_distance(lat0, (lon0 + lon1) / 2)
    assert on_edge == pytest.approx(0.0, abs=1e-6)

    # One tenth of a degree south of the park is roughly 11 km away.
    outside = model._edge_distance(lat0 - 0.1, (lon0 + lon1) / 2)
    assert 10.0 < outside < 12.0


def test_design_builds_every_driver_and_keeps_the_no_data_cells_out(
    features: list[dict],
) -> None:
    cells = [f["properties"] for f in features]
    design = model.build_design(cells)

    assert design.n_total == 685
    assert design.n_used == 681  # the 4 null-NDVI cells are excluded
    assert set(model.SPEC_EXOGENOUS) <= set(design.features)
    assert set(model.SPEC_EXPLANATORY) <= set(design.features)

    # Row-standardised weights: every row sums to 1 across k neighbours.
    assert design.W.sum(axis=1) == pytest.approx(np.ones(685))
    assert design.neighbours.shape == (685, model.K_NEIGHBOURS)
    # No cell is its own neighbour.
    assert not any(i in design.neighbours[i] for i in range(685))

    # Connectivity is the neighbour mean of forest, so it must stay in [0, 1].
    conn = design.features["conn"]
    assert conn.min() >= 0.0 and conn.max() <= 1.0


# ---------------------------------------------------------------------------
# The shipped figures, pinned against FORECAST_BASELINE.
# ---------------------------------------------------------------------------


def test_published_forecast_matches_the_baseline(bundle: dict) -> None:
    problems = ingest.validate_forecast(bundle)
    assert problems == []


def test_the_model_never_claims_to_be_predictive(bundle: dict) -> None:
    assert bundle["status"] == "explanatory"
    assert "not yet predictive" in bundle["status_label"]
    assert "not yet predictive" in bundle["headline"]


def test_spatial_cross_validation_is_worse_than_random(bundle: dict) -> None:
    """
    The central honest finding: holding out a random sample leaks, holding out
    a region does not, and the gap between them is the whole point of the page.
    """
    cv = bundle["cross_validation"]
    assert cv["random"]["r2"] > 0
    assert cv["spatial"]["r2"] < 0
    assert cv["random"]["r2"] - cv["spatial"]["r2"] > 0.3
    assert cv["spatial"]["folds"] >= 5
    assert "fails" in cv["verdict"]


def test_slope_is_the_one_robust_driver(bundle: dict) -> None:
    assert bundle["importance"][0]["name"] == "slope"
    slope = next(
        r for r in bundle["occurrence_model"]["odds"] if r["name"] == "slope"
    )
    # Odds well below 1: steep ground resists clearing.
    assert slope["odds_ratio"] < 0.1
    assert slope["significant"]


def test_neighbour_builtup_is_negative_and_explained(bundle: dict) -> None:
    """
    The counter-intuitive sign. It must be present AND carry its explanation,
    because an unexplained negative here reads as a broken model.
    """
    nbr = next(r for r in bundle["drivers"] if r["name"] == "nbr_builtup")
    assert nbr["beta"] < 0
    assert nbr["direction"] == "reduces loss"
    assert nbr["significant"]


def test_residual_clustering_is_reported_not_hidden(bundle: dict) -> None:
    sa = bundle["spatial_autocorrelation"]
    assert sa["outcome"]["moran_i"] > 0.3
    assert sa["outcome"]["p"] <= 0.05
    # Dependence survives the OLS, and the bundle says so.
    assert sa["residual_ols"]["moran_i"] > 0.2
    assert sa["residual_ols"]["p"] <= 0.05
    # The spatial model absorbs some of it, but not all.
    assert sa["residual_slx"]["moran_i"] < sa["residual_ols"]["moran_i"]
    assert sa["residual_slx"]["moran_i"] > 0.2


def test_collinearity_is_declared(bundle: dict) -> None:
    redundant = bundle["collinearity"]["redundant"]
    assert len(redundant) >= 3
    assert "unstable" in bundle["collinearity"]["reading"]


def test_pending_drivers_are_declared_not_fabricated(bundle: dict) -> None:
    pending = bundle["pending_drivers"]
    assert len(pending) == 2
    assert {p["status"] for p in pending} == {"pending"}
    names = " ".join(p["driver"].lower() for p in pending)
    assert "mining" in names or "quarr" in names
    assert "road" in names

    # And they must not have leaked into the fitted model.
    modelled = {d["name"] for d in bundle["drivers"]}
    assert not any("road" in n or "quarry" in n or "mine" in n for n in modelled)


def test_variance_explained_is_modest_and_carries_its_caveats(
    bundle: dict,
) -> None:
    rows = {r["spec"]: r for r in bundle["variance_explained"]}
    assert set(rows) == {"explanatory", "exogenous", "spatial"}
    for row in rows.values():
        # Nothing here should look like a strong model.
        assert 0.0 < row["r2"] < 0.35
        assert row["caveat"]
    # The specs improve in the documented order.
    assert rows["explanatory"]["r2"] < rows["exogenous"]["r2"] < rows["spatial"]["r2"]


def test_fitted_values_are_written_to_every_scored_cell(
    features: list[dict],
) -> None:
    fitted = [f["properties"].get("fitted_loss") for f in features]
    risk = [f["properties"].get("driver_risk") for f in features]

    assert sum(1 for v in fitted if v is not None) == 681
    assert sum(1 for v in fitted if v is None) == 4
    # A null NDVI cell cannot have a fitted value either.
    for f in features:
        props = f["properties"]
        if props.get("ndvi_loss") is None:
            assert props["fitted_loss"] is None
            assert props["driver_risk"] is None

    present = [v for v in risk if v is not None]
    assert min(present) == pytest.approx(0.0, abs=0.2)
    assert max(present) == pytest.approx(100.0, abs=0.2)


def test_the_baseline_itself_still_encodes_the_honest_finding() -> None:
    """
    Guard the guard. If someone "fixes" the baseline so the spatial CV figure
    is positive, the page's central claim would no longer be backed by it.
    """
    figures = ingest.FORECAST_BASELINE["figures"]
    assert figures["cv_spatial_r2"] < 0
    assert figures["cv_random_r2"] > figures["cv_spatial_r2"]
    assert figures["moran_residual_ols"] > 0.2
