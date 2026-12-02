"""
UTM <-> WGS84 geographic conversion on the WGS84 ellipsoid.

Why this exists instead of pyproj: the compiled pyproj extension modules are
blocked on this machine by a Windows Application Control policy, so the
reprojection is implemented directly from the published series expansions.

Method: Snyder, *Map Projections -- A Working Manual* (USGS Professional Paper
1395, 1987), the inverse and forward Transverse Mercator series in chapter 8.
Within a single 6-degree UTM zone the truncated series are accurate to a few
millimetres -- far beyond what a 1 km analysis grid needs.

The Aarnya register spine is EPSG:32643 (WGS 84 / UTM zone 43N), so the default
zone is 43. ``selftest()`` checks the implementation round-trips and agrees
with independently known control points before the pipeline relies on it.
"""

from __future__ import annotations

import math

# WGS84 defining parameters.
WGS84_A = 6378137.0  # semi-major axis, metres
WGS84_INV_F = 298.257223563  # inverse flattening

_F = 1.0 / WGS84_INV_F
E2 = 2 * _F - _F * _F  # first eccentricity squared, 0.00669437999014...
EP2 = E2 / (1.0 - E2)  # second eccentricity squared

K0 = 0.9996  # UTM scale factor on the central meridian
FALSE_EASTING = 500000.0
FALSE_NORTHING_SOUTH = 10000000.0


class ProjectionError(ValueError):
    """Raised for coordinates outside the domain of the conversion."""


def zone_central_meridian(zone: int) -> float:
    """Central meridian of a UTM zone, in degrees. Zone 43 -> 75 deg E."""
    if not 1 <= zone <= 60:
        raise ProjectionError(f"UTM zone {zone} is outside 1..60")
    return zone * 6.0 - 183.0


def utm_to_lonlat(
    easting: float,
    northing: float,
    zone: int = 43,
    northern: bool = True,
) -> tuple[float, float]:
    """
    Convert UTM easting/northing in metres to ``(longitude, latitude)`` in
    degrees. Returns lon/lat in that order to match GeoJSON position order.
    """
    if not math.isfinite(easting) or not math.isfinite(northing):
        raise ProjectionError(
            f"non-finite UTM coordinate ({easting}, {northing})"
        )

    x = easting - FALSE_EASTING
    y = northing if northern else northing - FALSE_NORTHING_SOUTH

    e1 = (1.0 - math.sqrt(1.0 - E2)) / (1.0 + math.sqrt(1.0 - E2))

    m = y / K0
    mu = m / (
        WGS84_A
        * (1.0 - E2 / 4.0 - 3.0 * E2**2 / 64.0 - 5.0 * E2**3 / 256.0)
    )

    # Footpoint latitude (Snyder 3-26).
    phi1 = (
        mu
        + (3.0 * e1 / 2.0 - 27.0 * e1**3 / 32.0) * math.sin(2.0 * mu)
        + (21.0 * e1**2 / 16.0 - 55.0 * e1**4 / 32.0) * math.sin(4.0 * mu)
        + (151.0 * e1**3 / 96.0) * math.sin(6.0 * mu)
        + (1097.0 * e1**4 / 512.0) * math.sin(8.0 * mu)
    )

    sin_phi1 = math.sin(phi1)
    cos_phi1 = math.cos(phi1)
    if abs(cos_phi1) < 1e-12:
        raise ProjectionError(
            "coordinate projects to a pole, where the inverse series is "
            "undefined"
        )
    tan_phi1 = sin_phi1 / cos_phi1

    c1 = EP2 * cos_phi1**2
    t1 = tan_phi1**2
    n1 = WGS84_A / math.sqrt(1.0 - E2 * sin_phi1**2)
    r1 = WGS84_A * (1.0 - E2) / (1.0 - E2 * sin_phi1**2) ** 1.5
    d = x / (n1 * K0)

    # Snyder 8-17 / 8-18.
    lat = phi1 - (n1 * tan_phi1 / r1) * (
        d**2 / 2.0
        - (5.0 + 3.0 * t1 + 10.0 * c1 - 4.0 * c1**2 - 9.0 * EP2) * d**4 / 24.0
        + (
            61.0
            + 90.0 * t1
            + 298.0 * c1
            + 45.0 * t1**2
            - 252.0 * EP2
            - 3.0 * c1**2
        )
        * d**6
        / 720.0
    )

    lon_offset = (
        d
        - (1.0 + 2.0 * t1 + c1) * d**3 / 6.0
        + (
            5.0
            - 2.0 * c1
            + 28.0 * t1
            - 3.0 * c1**2
            + 8.0 * EP2
            + 24.0 * t1**2
        )
        * d**5
        / 120.0
    ) / cos_phi1

    lon = math.radians(zone_central_meridian(zone)) + lon_offset
    return (math.degrees(lon), math.degrees(lat))


def lonlat_to_utm(
    lon: float,
    lat: float,
    zone: int = 43,
) -> tuple[float, float]:
    """
    Convert ``(longitude, latitude)`` in degrees to UTM easting/northing in
    metres for the given zone. Used by the self-test and to place known
    lon/lat control points onto the register grid.
    """
    if not -90.0 <= lat <= 90.0:
        raise ProjectionError(f"latitude {lat} is outside -90..90")
    if abs(lat) > 89.0:
        raise ProjectionError(
            f"latitude {lat} is too close to a pole for UTM"
        )

    phi = math.radians(lat)
    lam = math.radians(lon)
    lam0 = math.radians(zone_central_meridian(zone))

    sin_phi = math.sin(phi)
    cos_phi = math.cos(phi)
    tan_phi = math.tan(phi)

    n = WGS84_A / math.sqrt(1.0 - E2 * sin_phi**2)
    t = tan_phi**2
    c = EP2 * cos_phi**2
    a_term = (lam - lam0) * cos_phi

    # Meridional arc (Snyder 3-21).
    m = WGS84_A * (
        (1.0 - E2 / 4.0 - 3.0 * E2**2 / 64.0 - 5.0 * E2**3 / 256.0) * phi
        - (3.0 * E2 / 8.0 + 3.0 * E2**2 / 32.0 + 45.0 * E2**3 / 1024.0)
        * math.sin(2.0 * phi)
        + (15.0 * E2**2 / 256.0 + 45.0 * E2**3 / 1024.0) * math.sin(4.0 * phi)
        - (35.0 * E2**3 / 3072.0) * math.sin(6.0 * phi)
    )

    easting = (
        K0
        * n
        * (
            a_term
            + (1.0 - t + c) * a_term**3 / 6.0
            + (5.0 - 18.0 * t + t**2 + 72.0 * c - 58.0 * EP2)
            * a_term**5
            / 120.0
        )
        + FALSE_EASTING
    )

    northing = K0 * (
        m
        + n
        * tan_phi
        * (
            a_term**2 / 2.0
            + (5.0 - t + 9.0 * c + 4.0 * c**2) * a_term**4 / 24.0
            + (61.0 - 58.0 * t + t**2 + 600.0 * c - 330.0 * EP2)
            * a_term**6
            / 720.0
        )
    )
    if lat < 0:
        northing += FALSE_NORTHING_SOUTH
    return (easting, northing)


def selftest() -> None:
    """
    Verify the conversion before the pipeline depends on it.

    Two independent checks:

    1. Round-trip -- forward then inverse over a lattice covering the study
       area must return the starting lon/lat to within 5e-9 degrees, i.e.
       about 0.5 mm. That bound is the truncation limit of Snyder's
       sixth-order series, not a defect; the grid cells are 1 km across.
    2. Control points -- the exact structural identities of the zone (origin
       and central meridian), plus the corners of the Aarnya register grid,
       whose WGS84 bounding box the build brief states independently.

    Raises ``AssertionError`` on failure.
    """
    # 1. Round-trip across the study area and well beyond it.
    worst = 0.0
    lon = 72.0
    while lon <= 74.01:
        lat = 18.5
        while lat <= 20.01:
            e, n = lonlat_to_utm(lon, lat)
            back_lon, back_lat = utm_to_lonlat(e, n)
            worst = max(worst, abs(back_lon - lon), abs(back_lat - lat))
            lat += 0.1
        lon += 0.1
    assert worst < 5e-9, f"round-trip error {worst:.3e} deg exceeds 5e-9"

    # 2a. On the central meridian of zone 43, easting is exactly the false
    #     easting and northing is k0 x the meridional arc.
    e, n = lonlat_to_utm(75.0, 19.0)
    assert abs(e - FALSE_EASTING) < 1e-6, f"central meridian easting {e}"

    # 2b. The equator on the central meridian is the zone origin.
    e, n = lonlat_to_utm(75.0, 0.0)
    assert abs(e - FALSE_EASTING) < 1e-6 and abs(n) < 1e-6, (
        f"zone 43 origin came out as ({e}, {n})"
    )

    # 2c. The corners of the register grid's UTM bounding box must land in
    #     the neighbourhood of the WGS84 box that section 0c of the build
    #     brief states (lon 72.82257..73.02499, lat 19.11108..19.52651).
    #     This is deliberately a loose bound: because meridians converge
    #     toward the pole, a UTM rectangle is not a lon/lat rectangle, and
    #     the 685 cells do not fill their own bounding rectangle. The exact
    #     comparison against the brief's figures is done in the ingest's
    #     --validate pass, over the real reprojected geometry.
    sw_lon, sw_lat = utm_to_lonlat(271000.0, 2114000.0)
    ne_lon, ne_lat = utm_to_lonlat(293000.0, 2161000.0)
    assert abs(sw_lon - 72.82257) < 0.01, f"grid SW lon {sw_lon:.6f}"
    assert abs(sw_lat - 19.11108) < 0.01, f"grid SW lat {sw_lat:.6f}"
    assert abs(ne_lon - 73.02499) < 0.01, f"grid NE lon {ne_lon:.6f}"
    assert abs(ne_lat - 19.52651) < 0.01, f"grid NE lat {ne_lat:.6f}"

    # 2d. Inverse then forward must return the same UTM metres.
    for easting, northing in ((271000.0, 2114000.0), (293000.0, 2161000.0)):
        lon, lat = utm_to_lonlat(easting, northing)
        back_e, back_n = lonlat_to_utm(lon, lat)
        assert abs(back_e - easting) < 1e-3 and abs(back_n - northing) < 1e-3, (
            f"UTM round-trip drifted: ({easting}, {northing}) -> "
            f"({back_e:.4f}, {back_n:.4f})"
        )


if __name__ == "__main__":
    selftest()
    print("projection selftest: OK")
    for e, n in ((271000.0, 2114000.0), (293000.0, 2161000.0)):
        lon, lat = utm_to_lonlat(e, n)
        print(f"  UTM 43N ({e:.0f}, {n:.0f}) -> {lon:.6f} E, {lat:.6f} N")
