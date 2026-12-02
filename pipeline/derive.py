"""
Derived metrics (build brief section 6).

Kept separate from I/O so the formulas can be unit-tested directly and so the
API can recompute tiers at runtime when an operator changes a threshold on
/admin, without re-reading the shapefile.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

# Default thresholds. Section 6 requires these to be runtime-configurable and
# persisted, so these are seeds for the `thresholds` table, not constants the
# rest of the code reads directly.
DEFAULT_THRESHOLDS: dict[str, float] = {
    "tier_red_pct": 97.0,
    "tier_orange_pct": 89.0,
    "tier_yellow_pct": 71.0,
    "habitat_ndvi_loss": 0.05,
    "ndvi_loss_scale": 0.08,
    "people_scale": 25000.0,
    "weight_interface": 0.40,
    "weight_habitat": 0.35,
    "weight_people": 0.25,
}

TIER_ORDER = ("green", "yellow", "orange", "red")
TIER_LABELS = {
    "green": "Normal",
    "yellow": "Watch",
    "orange": "Elevated",
    "red": "Priority",
}


def clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    """Clamp to [low, high]. NaN clamps to ``low`` rather than propagating."""
    if value != value:  # NaN
        return low
    return max(low, min(high, value))


def interface_index(forest: float | None, builtup: float | None) -> float | None:
    """
    The interface index -- the mathematical heart of the thesis.

        interface = clamp(4 x forest x builtup, 0, 1)

    Peaks at a 50/50 forest/built-up mix, which is precisely the squeezed park
    edge. A cell that is pure forest or pure city scores 0: that is not where
    conflict happens.
    """
    if forest is None or builtup is None:
        return None
    return clamp(4.0 * forest * builtup)


def exposure_score(
    interface: float | None,
    ndvi_loss: float | None,
    people: float | None,
    thresholds: dict[str, float] | None = None,
) -> tuple[float | None, bool]:
    """
    Exposure score on 0-100 (brief section 6)::

        exposure = 100 x (0.40 x interface
                        + 0.35 x clamp(ndvi_loss / 0.08, 0, 1)
                        + 0.25 x clamp(people / 25000, 0, 1))

    Returns ``(score, partial)``.

    ``partial`` is True when a component was missing. Four cells in the real
    grid have no NDVI measurement (water or bare rock). The brief forbids
    coercing those nulls to 0 -- doing so would silently assert "no habitat
    loss here", which is a claim the data does not support -- but every cell
    still needs a rank. So for those cells the habitat term is dropped and the
    remaining weights are renormalised to keep the score on the same 0-100
    scale. The cell is flagged ``partial`` and the UI labels it, so the score
    is never passed off as a complete measurement.

    A negative ``ndvi_loss`` means the cell got *greener*; it clamps to 0,
    contributing nothing, which is correct -- greening is not a risk signal.
    """
    t = {**DEFAULT_THRESHOLDS, **(thresholds or {})}
    terms: list[tuple[float, float]] = []  # (weight, value in 0..1)
    partial = False

    if interface is None:
        partial = True
    else:
        terms.append((t["weight_interface"], clamp(interface)))

    if ndvi_loss is None:
        partial = True
    else:
        scale = t["ndvi_loss_scale"] or DEFAULT_THRESHOLDS["ndvi_loss_scale"]
        terms.append((t["weight_habitat"], clamp(ndvi_loss / scale)))

    if people is None:
        partial = True
    else:
        scale = t["people_scale"] or DEFAULT_THRESHOLDS["people_scale"]
        terms.append((t["weight_people"], clamp(people / scale)))

    weight_sum = sum(w for w, _ in terms)
    if weight_sum <= 0:
        return None, True

    score = 100.0 * sum(w * v for w, v in terms) / weight_sum
    return score, partial


def resistance_score(
    builtup: float | None,
    forest: float | None,
    slope: float | None,
    slope_scale: float = 25.0,
) -> float | None:
    """
    Movement resistance on 0-100 for the connectivity screen (brief 8.7)::

        resistance = 100 x (0.45 x builtup
                          + 0.35 x (1 - forest)
                          + 0.20 x clamp(slope / 25, 0, 1))

    Built-up land is weighted highest because it is the hardest barrier for a
    leopard to cross; absent tree cover is next; steep ground is a real but
    milder cost. This is the input a circuit-theory solver would consume --
    Aarnya renders the surface and the pinch points it implies, and does not
    claim to have run Circuitscape.
    """
    if builtup is None or forest is None:
        return None
    slope_term = 0.0 if slope is None else clamp(slope / slope_scale)
    return 100.0 * (
        0.45 * clamp(builtup) + 0.35 * (1.0 - clamp(forest)) + 0.20 * slope_term
    )


def percentile(values: list[float], pct: float) -> float:
    """
    Linear-interpolation percentile, matching numpy's default method so the
    tier cut-offs are reproducible by anyone checking the numbers.
    """
    if not values:
        raise ValueError("percentile of an empty sequence")
    if not 0.0 <= pct <= 100.0:
        raise ValueError(f"percentile {pct} outside 0..100")
    ordered = sorted(values)
    if len(ordered) == 1:
        return ordered[0]
    rank = (pct / 100.0) * (len(ordered) - 1)
    low = math.floor(rank)
    high = math.ceil(rank)
    if low == high:
        return ordered[int(rank)]
    return ordered[low] + (ordered[high] - ordered[low]) * (rank - low)


@dataclass
class TierCutoffs:
    """Exposure cut-offs derived from the real distribution."""

    red: float
    orange: float
    yellow: float
    percentiles: dict[str, float] = field(default_factory=dict)

    def tier_for(self, exposure: float | None) -> str:
        if exposure is None:
            return "green"
        if exposure >= self.red:
            return "red"
        if exposure >= self.orange:
            return "orange"
        if exposure >= self.yellow:
            return "yellow"
        return "green"


def tier_cutoffs(
    exposures: list[float],
    thresholds: dict[str, float] | None = None,
) -> TierCutoffs:
    """
    Compute exposure cut-offs from percentiles of the real distribution.

    The brief requires the percentile basis to be stated in the UI, which is
    why the percentiles travel with the cut-offs.
    """
    t = {**DEFAULT_THRESHOLDS, **(thresholds or {})}
    return TierCutoffs(
        red=percentile(exposures, t["tier_red_pct"]),
        orange=percentile(exposures, t["tier_orange_pct"]),
        yellow=percentile(exposures, t["tier_yellow_pct"]),
        percentiles={
            "red": t["tier_red_pct"],
            "orange": t["tier_orange_pct"],
            "yellow": t["tier_yellow_pct"],
        },
    )


def habitat_trigger(
    ndvi_loss: float | None,
    threshold: float = DEFAULT_THRESHOLDS["habitat_ndvi_loss"],
) -> bool | None:
    """
    Trigger 1. Returns None where there is no measurement -- a null is not a
    "no", and the UI shows it as "no data".
    """
    if ndvi_loss is None:
        return None
    return ndvi_loss >= threshold


EARTH_RADIUS_KM = 6371.0088


def haversine_km(
    lon1: float, lat1: float, lon2: float, lat2: float
) -> float:
    """Great-circle distance in kilometres."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = (
        math.sin(dp / 2.0) ** 2
        + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_KM * math.asin(math.sqrt(min(1.0, a)))


def nearest(
    lon: float,
    lat: float,
    candidates: list[dict],
) -> tuple[dict | None, float | None]:
    """Nearest candidate by great-circle distance, with the distance in km."""
    best: dict | None = None
    best_km: float | None = None
    for c in candidates:
        km = haversine_km(lon, lat, c["lon"], c["lat"])
        if best_km is None or km < best_km:
            best, best_km = c, km
    return best, best_km
