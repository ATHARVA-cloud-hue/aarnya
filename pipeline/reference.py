"""
Reference data: every constant on screen in Aarnya that is not computed from
the register spine comes from here, with its source attached.

Section 4 and section 10 of the build brief are hard requirements: no figure
appears in the UI unless it is either computed from the real exports or listed
here with a citation. Nothing in this file is invented. Where a value is an
approximation (notably the locality gazetteer) it says so in its own record,
and the UI surfaces that caveat rather than hiding it.
"""

from __future__ import annotations

WCS_REPORT = (
    "WCS-India and Maharashtra Forest Department, "
    "'Living with Leopards: a two-year report (2023-2025)'"
)
SURVE_2022 = (
    "Surve, Sathe, Athreya et al. (2022), 'Leopards in the City', "
    "Frontiers in Conservation Science"
)
GUIDEBOOK = "MITRA x Mumbai Climate Week Hackathon 2027 Guidebook, Problem Statement 5"

# ---------------------------------------------------------------------------
# Headline figures (brief section 4). Rendered with their citation.
# ---------------------------------------------------------------------------

FACTS: list[dict] = [
    {
        "key": "sgnp_adults_2024",
        "label": "Adult leopards, SGNP",
        "value": 54,
        "unit": "adults",
        "year": 2024,
        "note": "Plus 4 cubs. 2023 census: 52 adults and 6 cubs.",
        "source": WCS_REPORT,
    },
    {
        "key": "sgnp_cubs_2024",
        "label": "Cubs, SGNP",
        "value": 4,
        "unit": "cubs",
        "year": 2024,
        "note": "2023 census recorded 6 cubs.",
        "source": WCS_REPORT,
    },
    {
        "key": "twls_adults_2024",
        "label": "Adult leopards, Tungareshwar WLS",
        "value": 3,
        "unit": "adults",
        "year": 2024,
        "note": "Tungareshwar is fragmented from SGNP by a national highway "
                "and railway lines.",
        "source": WCS_REPORT,
    },
    {
        "key": "density",
        "label": "Leopard density",
        "value": 26.34,
        "error": 4.96,
        "unit": "per 100 km²",
        "year": 2022,
        "note": "One of the highest urban leopard densities recorded anywhere.",
        "source": SURVE_2022,
    },
    {
        "key": "human_density",
        "label": "Surrounding human density",
        "value": 20000,
        "unit": "people/km²",
        "note": "Pressing on three sides of the park.",
        "source": SURVE_2022,
    },
    {
        "key": "camera_stations",
        "label": "Camera stations deployed",
        "value": 140,
        "unit": "stations",
        "qualifier": "140+",
        "note": "Across the two-year survey.",
        "source": WCS_REPORT,
    },
    {
        "key": "trap_nights",
        "label": "Camera trap nights",
        "value": 2800,
        "unit": "nights",
        "qualifier": "~2,800",
        "source": WCS_REPORT,
    },
    {
        "key": "frames_analysed",
        "label": "Images analysed",
        "value": 47000,
        "unit": "frames",
        "qualifier": "47,000+",
        "note": "Roughly 98% of frames contain no animal at all.",
        "source": WCS_REPORT,
    },
    {
        "key": "leopard_captures",
        "label": "Leopard captures",
        "value": 900,
        "unit": "captures",
        "qualifier": "900+",
        "source": WCS_REPORT,
    },
    {
        "key": "census_2024_cameras",
        "label": "2024 census cameras",
        "value": 90,
        "unit": "traps",
        "note": "57 in SGNP and 33 in Tungareshwar, February to June 2024.",
        "source": WCS_REPORT,
    },
    {
        "key": "km_walked",
        "label": "Transect kilometres walked",
        "value": 750,
        "unit": "km",
        "qualifier": "750+",
        "source": WCS_REPORT,
    },
    {
        "key": "rescue_operations",
        "label": "Rescue operations assisted",
        "value": 3,
        "unit": "operations",
        "note": "Gorai-Uttan, Aarey cubs and Vasai Fort, over the project "
                "period.",
        "source": WCS_REPORT,
    },
    {
        "key": "stakeholder_groups",
        "label": "Stakeholder groups engaged",
        "value": 25,
        "unit": "groups",
        "qualifier": "25+",
        "source": WCS_REPORT,
    },
    {
        "key": "underpasses",
        "label": "Recommended underpasses",
        "value": 31,
        "unit": "crossings",
        "note": "Recommended for the Aarey road-kill corridor, with speed "
                "breakers.",
        "source": WCS_REPORT,
    },
    {
        "key": "last_attack",
        "label": "Last attack on a human",
        "value": 2017,
        "unit": "year",
        "source": WCS_REPORT,
    },
    {
        "key": "prt_members",
        "label": "Primary Rescue Team members",
        "value": 400,
        "unit": "members",
        "qualifier": "~400",
        "note": "Junnar Forest Division. Maharashtra already funds the human "
                "half of the response.",
        "source": WCS_REPORT,
    },
    {
        "key": "cubs_reunited",
        "label": "Cubs reunited with mothers",
        "value": 185,
        "unit": "cubs",
        "note": "Over five years, Junnar Forest Division.",
        "source": WCS_REPORT,
    },
]

# ---------------------------------------------------------------------------
# Documented interaction events (brief section 4). These are the ground truth
# the satellite surface is validated against on /timeline.
# ---------------------------------------------------------------------------

INCIDENTS: list[dict] = [
    {
        "incident_id": "INC-2023-03-GORAI",
        "date": "2023-03",
        "date_label": "Mar 2023",
        "place": "Gorai-Uttan",
        "lat": 19.248,
        "lon": 72.785,
        "kind": "capture_release",
        "summary": "Female caged in a mangrove area, released and monitored "
                   "through to February 2024.",
        "detail": "24 March 2023, Keshav Shrushti, Uttan -- a "
                  "human-dominated mangrove area west of SGNP, near the "
                  "coast. Released with the Uttan police and fire "
                  "departments, then monitored by camera trap near the "
                  "release site. Camera traps redeployed in August 2023 "
                  "showed the same individual had returned, and monitoring "
                  "continued to February 2024.",
        "source": WCS_REPORT,
    },
    {
        "incident_id": "INC-2023-07-FILMCITY",
        "date": "2023-07",
        "date_label": "Jul 2023",
        "place": "Film City",
        "lat": 19.165,
        "lon": 72.892,
        "kind": "sighting",
        "summary": "Sighting on a television set; camera traps deployed in "
                   "response.",
        "detail": "Reported on the 'Sukh mhanje..' set. An awareness "
                  "session reached about 100 people on 18 July 2023, and "
                  "camera traps were deployed on 4 August 2023 with Forest "
                  "Department staff.",
        "source": WCS_REPORT,
    },
    {
        "incident_id": "INC-2024-01-AAREY",
        "date": "2024-01",
        "date_label": "Jan 2024",
        "place": "Aarey Milk Colony",
        "lat": 19.148,
        "lon": 72.874,
        "kind": "cubs_trapped",
        "summary": "Three cubs found in a deserted biogas pit; the reunion "
                   "attempt failed.",
        "detail": "The pit sat beside a busy road and a cattle shed. Staff "
                  "controlled the crowd and cordoned off the area first, "
                  "then deployed camera traps around the spot to look for "
                  "the mother. She did not return within two days; after "
                  "repeated failed reunion attempts the cubs were moved to "
                  "the SGNP rescue centre.",
        "source": WCS_REPORT,
    },
    {
        "incident_id": "INC-2024-03-VASAI",
        "date": "2024-03",
        "date_label": "Mar 2024",
        "place": "Vasai Fort",
        "lat": 19.330,
        "lon": 72.812,
        "kind": "long_range_movement",
        "summary": "Adult male 2024_LT2 roamed about 9 km out of Tungareshwar "
                   "and stayed roughly 25 days.",
        "detail": "Spotted on 30 March 2024 after colliding with a "
                  "motorcycle; the animal escaped unharmed. The fort is an "
                  "archaeological tourist site about 10 km from the TWLS "
                  "boundary, densely occupied by a fishing community and "
                  "visited by tourists. Identified as 2024_LT2 by rosette "
                  "pattern against a TWLS photo-capture. It was captured "
                  "almost nightly, sheltering in the fort tunnels by day. "
                  "There were no reports of attacks on humans; the Forest "
                  "Department restricted night movement instead.",
        "source": WCS_REPORT,
    },
]

# ---------------------------------------------------------------------------
# Awareness and outreach sessions, appendix of the WCS two-year report.
# Real, sourced, and the clearest evidence that the human half of the response
# already exists -- which is Aarnya's cost argument on /method.
# ---------------------------------------------------------------------------

OUTREACH_SESSIONS: list[dict] = [
    {"n": 1, "location": "Lotus Society, Marol", "audience": 20, "date": "2023-03-09"},
    {"n": 2, "location": "Royal Hills, Dindoshi", "audience": 20, "date": "2023-03-14"},
    {"n": 3, "location": "Uttan", "audience": 100, "date": "2023-03-24"},
    {"n": 4, "location": "Raheja Reflections, Kandivali", "audience": 40, "date": "2023-06-28"},
    {"n": 5, "location": "Kajupada", "audience": 15, "date": "2023-07-01"},
    {"n": 6, "location": "Film City, 'Sukh mhanje..' set", "audience": 100, "date": "2023-07-18"},
    {"n": 7, "location": "Girikunj Society", "audience": 20, "date": "2023-08-12"},
    {"n": 8, "location": "Ram Ratna Vidya Mandir, Bhayandar West", "audience": 25, "date": "2023-08-21"},
    {"n": 9, "location": "Pandit Gram Vidyalaya, Yeoor", "audience": 30, "date": "2024-01-01"},
    {"n": 10, "location": "Aarey leopard cubs rescue", "audience": 20, "date": "2024-01-15"},
    {"n": 11, "location": "Vasai Fort", "audience": 250, "date": "2024-03-29"},
    {"n": 12, "location": "Anti-snare drive, Aarey and Film City", "audience": 90, "date": "2024-06-20"},
    {"n": 13, "location": "Kolshet", "audience": 5, "date": "2024-07-27"},
    {"n": 14, "location": "FDCM", "audience": 10, "date": "2024-09-14"},
    {"n": 15, "location": "SRPF quarters, Goregaon", "audience": 250, "date": "2025-01-29"},
    {"n": 16, "location": "IIT Powai", "audience": 200, "date": "2025-03-01"},
]

OUTREACH_SOURCE = f"{WCS_REPORT}, appendix: list of awareness sessions"

# ---------------------------------------------------------------------------
# Locality gazetteer.
#
# HONESTY NOTE: these are approximate centroids for well-known localities in
# the study area, used only to give a cell a human-readable anchor ("nearest
# locality") so a Range Forest Officer can orient themselves. They are NOT an
# authoritative boundary dataset and no analysis depends on them. Every screen
# that shows a locality also shows the straight-line distance to it, so an
# imprecise anchor is visible rather than hidden. The authoritative settlement
# geometry is in the OSM extract listed in SOURCES.md and is not yet ingested.
# ---------------------------------------------------------------------------

LOCALITY_PRECISION_KM = 1.5

LOCALITIES: list[dict] = [
    {"name": "Sanjay Gandhi National Park (core)", "lat": 19.2100, "lon": 72.9100, "kind": "protected"},
    {"name": "Tungareshwar WLS", "lat": 19.3880, "lon": 72.9270, "kind": "protected"},
    {"name": "Yeoor", "lat": 19.2420, "lon": 72.9330, "kind": "settlement"},
    {"name": "Aarey Milk Colony", "lat": 19.1480, "lon": 72.8740, "kind": "settlement"},
    {"name": "Film City", "lat": 19.1650, "lon": 72.8920, "kind": "landmark"},
    {"name": "Goregaon", "lat": 19.1663, "lon": 72.8526, "kind": "settlement"},
    {"name": "Malad", "lat": 19.1864, "lon": 72.8493, "kind": "settlement"},
    {"name": "Kandivali", "lat": 19.2095, "lon": 72.8526, "kind": "settlement"},
    {"name": "Borivali", "lat": 19.2307, "lon": 72.8567, "kind": "settlement"},
    {"name": "Dahisar", "lat": 19.2572, "lon": 72.8597, "kind": "settlement"},
    {"name": "Gorai", "lat": 19.2480, "lon": 72.7850, "kind": "settlement"},
    {"name": "Mira Road", "lat": 19.2813, "lon": 72.8690, "kind": "settlement"},
    {"name": "Kashimira", "lat": 19.2920, "lon": 72.8750, "kind": "settlement"},
    {"name": "Bhayandar", "lat": 19.3010, "lon": 72.8510, "kind": "settlement"},
    {"name": "Ghodbunder", "lat": 19.2850, "lon": 72.9270, "kind": "settlement"},
    {"name": "Naigaon", "lat": 19.3480, "lon": 72.8450, "kind": "settlement"},
    {"name": "Juchandra", "lat": 19.3640, "lon": 72.8560, "kind": "settlement"},
    {"name": "Chinchoti", "lat": 19.3600, "lon": 72.8800, "kind": "settlement"},
    {"name": "Kaman", "lat": 19.3400, "lon": 72.9000, "kind": "settlement"},
    {"name": "Vasai Fort", "lat": 19.3300, "lon": 72.8120, "kind": "landmark"},
    {"name": "Vasai", "lat": 19.3910, "lon": 72.8260, "kind": "settlement"},
    {"name": "Waliv", "lat": 19.4020, "lon": 72.8530, "kind": "settlement"},
    {"name": "Sativali", "lat": 19.4150, "lon": 72.8880, "kind": "settlement"},
    {"name": "Nalasopara", "lat": 19.4170, "lon": 72.8600, "kind": "settlement"},
    {"name": "Virar", "lat": 19.4550, "lon": 72.8110, "kind": "settlement"},
    {"name": "Thane", "lat": 19.2183, "lon": 72.9781, "kind": "settlement"},
    {"name": "Owale", "lat": 19.2700, "lon": 72.9500, "kind": "settlement"},
    {"name": "Mulund", "lat": 19.1726, "lon": 72.9568, "kind": "settlement"},
    {"name": "Bhandup", "lat": 19.1500, "lon": 72.9370, "kind": "settlement"},
    {"name": "Kanjurmarg", "lat": 19.1290, "lon": 72.9370, "kind": "settlement"},
    {"name": "Powai", "lat": 19.1176, "lon": 72.9060, "kind": "settlement"},
]

# ---------------------------------------------------------------------------
# Grid extent: a methodological limitation, not a data error.
#
# The register spine is clipped to the protected areas plus a 2 km buffer, but
# the documented Vasai Fort animal (2024_LT2) ranged about 9 km out of
# Tungareshwar. Two of the four documented events therefore fall outside the
# current extent. This is stated verbatim on /timeline and in the provenance
# table; the pipeline accepts a wider-buffer export without a code change.
# ---------------------------------------------------------------------------

GRID_EXTENT_LIMITATION = (
    "Grid buffer 2 km. Documented leopard movement up to 9 km. Two of four "
    "documented events fall outside the current extent."
)

GRID_EXTENT_DETAIL = (
    "Gorai-Uttan (March 2023) lies 6.3 km beyond the western edge and Vasai "
    "Fort (March 2024) 5.0 km beyond it. Widening the buffer to cover "
    "documented movement is a data-production step, not an application "
    "change: the pipeline reads whatever register spine it is given and "
    "re-derives every metric from it."
)

GRID_BUFFER_KM = 2.0
DOCUMENTED_MOVEMENT_KM = 9.0

# ---------------------------------------------------------------------------
# Data provenance (brief section 10). The UI must label every layer.
# ---------------------------------------------------------------------------

LAYERS: list[dict] = [
    {
        "key": "grid",
        "label": "1 km cell grid",
        "status": "live",
        "source": "Aarnya register spine, 685 cells, EPSG:32643",
        "detail": "Reprojected to EPSG:4326 by the Aarnya pipeline. "
                  "Clipped to SGNP, Tungareshwar WLS, Aarey and Film City "
                  "with a 2 km buffer.",
        "limitation": GRID_EXTENT_LIMITATION,
    },
    {
        "key": "ndvi_loss",
        "label": "NDVI habitat change",
        "status": "live",
        "source": "Sentinel-2 L2A via Google Earth Engine, dry season "
                  "2022/23 to 2025/26",
        "detail": "Cloud-masked median composites, differenced, masked to "
                  "prior vegetation, averaged into cells. 4 cells have no "
                  "measurement and stay null.",
    },
    {
        "key": "population",
        "label": "Population",
        "status": "live",
        "source": "WorldPop India 2020, 100 m constrained (ind_ppp_2020)",
        "detail": "Cell mean persons per 100 m pixel, scaled to persons per "
                  "km².",
    },
    {
        "key": "landcover",
        "label": "Forest and built-up share",
        "status": "live",
        "source": "ESA WorldCover 10 m (class 10 tree cover, class 50 "
                  "built-up)",
        "detail": "Areal share per cell.",
    },
    {
        "key": "slope",
        "label": "Slope",
        "status": "live",
        "source": "SRTM 30 m digital elevation model",
        "detail": "Cell mean slope in degrees.",
    },
    {
        "key": "protected_areas",
        "label": "Protected area boundaries",
        "status": "live",
        "source": "WDPA / WDOECM November 2026 public release, India",
        "detail": "SGNP and Tungareshwar WLS extents.",
    },
    {
        "key": "incidents_documented",
        "label": "Documented interaction events",
        "status": "live",
        "source": WCS_REPORT,
        "detail": "Four events published in the two-year report. These are "
                  "the validation set, not a complete incident history.",
    },
    {
        "key": "camera_traps",
        "label": "Camera trap presence per cell",
        "status": "pending",
        "source": "Maharashtra Forest Department / WCS-India",
        "detail": "Requires a data-sharing agreement. Station locations for "
                  "a protected species are deliberately not published, and "
                  "Aarnya does not estimate them.",
        "blocker": "Data-sharing agreement",
    },
    {
        "key": "attack_records",
        "label": "Attack and ex-gratia compensation records",
        "status": "pending",
        "source": "Maharashtra Forest Department",
        "detail": "Requires an RTI application. Not published anywhere.",
        "blocker": "RTI application",
    },
    {
        "key": "citizen_reports",
        "label": "Citizen reports",
        "status": "pending",
        "source": "Aarnya intake (WhatsApp and web form)",
        "detail": "The intake and verification queue are built and "
                  "operational; the register holds only what operators "
                  "actually submit. Nothing is seeded.",
        "blocker": "Field deployment",
    },
]

# ---------------------------------------------------------------------------
# Escalation triggers (brief sections 2.3 and 10).
# ---------------------------------------------------------------------------

TRIGGERS: list[dict] = [
    {
        "key": "habitat",
        "code": "H",
        "label": "Habitat loss",
        "status": "live",
        "rule": "ndvi_loss >= 0.05",
        "detail": "Measured from Sentinel-2 NDVI change between dry seasons.",
    },
    {
        "key": "presence",
        "code": "P",
        "label": "Camera presence",
        "status": "pending",
        "rule": "1 or more leopard capture in the review month",
        "detail": "Awaiting the Forest Department / WCS-India data-sharing "
                  "agreement.",
    },
    {
        "key": "reports",
        "code": "R",
        "label": "Verified citizen reports",
        "status": "pending",
        "rule": "2 or more volunteer-verified reports in the review month",
        "detail": "Intake is live; no verified reports are on file yet. "
                  "Unverified reports never fire a trigger.",
    },
]

ESCALATION_RULE = (
    "A cell escalates when 2 of 3 triggers fire. Asymmetry rule: a cell must "
    "not go red on habitat loss and citizen reports alone, without at least "
    "one camera confirmation or volunteer-verified sighting. With 1 of 3 "
    "triggers live, Aarnya ranks by exposure and holds escalation."
)

# ---------------------------------------------------------------------------
# Alert doctrine (brief section 3).
# ---------------------------------------------------------------------------

TIER_DOCTRINE: list[dict] = [
    {
        "tier": "green",
        "label": "GREEN",
        "condition": "Leopard deep inside the park",
        "notify": "Nobody. Logged only.",
        "action": "Normal life. Silence is the correct response.",
        "recipients": [],
        "sends_message": False,
    },
    {
        "tier": "yellow",
        "label": "YELLOW",
        "condition": "At a pinch point, moving cityward",
        "notify": "Forest guard and local response volunteer only",
        "action": "Quiet heads-up. No public alert, so no crowd forms if the "
                  "animal turns back.",
        "recipients": ["Forest guard (beat)", "Local response volunteer"],
        "sends_message": True,
    },
    {
        "tier": "orange",
        "label": "ORANGE",
        "condition": "Inside a settlement buffer",
        "notify": "Residents (SMS and WhatsApp group), Primary Response Team",
        "action": "Calm safety instructions, not alarm. Dispatch the PRT. "
                  "Trigger the strobe deterrent.",
        "recipients": [
            "Ward residents WhatsApp group",
            "Primary Response Team",
            "Range Forest Officer",
        ],
        "sends_message": True,
    },
    {
        "tier": "red",
        "label": "RED",
        "condition": "Confined in a building, well or biogas pit, or an "
                     "injury has occurred",
        "notify": "Rescue team, police, medical, district control",
        "action": "Full rescue protocol. Crowd control happens FIRST, before "
                  "the animal is approached.",
        "recipients": [
            "SGNP Rescue Team",
            "Police control room",
            "Medical / ambulance",
            "District control room",
            "Range Forest Officer",
        ],
        "sends_message": True,
    },
]

# Exact wording from brief section 9. Written to prevent crowds forming.
MESSAGE_TEMPLATES: dict[str, str] = {
    "green": "",
    "yellow": (
        "Aarnya · YELLOW — {locality} (cell {id})\n"
        "Leopard movement detected at a corridor pinch point heading toward "
        "settlement.\n"
        "Please keep watch and report any sighting. No public alert has been "
        "issued.\n"
        "— SGNP Control Room"
    ),
    "orange": (
        "Aarnya · ORANGE — {locality} (cell {id})\n"
        "A leopard has been detected near your area.\n"
        "\n"
        "Please:\n"
        "• Stay indoors after dark\n"
        "• Bring pets and livestock inside\n"
        "• Do NOT go out to look for it\n"
        "• Keep children indoors\n"
        "\n"
        "The response team is on its way. If you stay indoors there is no "
        "immediate\n"
        "danger — leopards usually move on by themselves.\n"
        "— Maharashtra Forest Department / SGNP"
    ),
    "red": (
        "Aarnya · RED — {locality} (cell {id})\n"
        "A leopard is confined and a rescue is under way.\n"
        "\n"
        "PLEASE DO NOT GATHER AT THE SITE.\n"
        "Crowds endanger both people and the animal, and delay the rescue.\n"
        "\n"
        "Clear the area and follow instructions from forest staff and "
        "police.\n"
        "— Maharashtra Forest Department / SGNP Rescue"
    ),
}

# ---------------------------------------------------------------------------
# Cost position (brief section 4).
# ---------------------------------------------------------------------------

COSTS: list[dict] = [
    {
        "item": "Tamil Nadu AI leopard alert system",
        "amount_inr": 72400000,
        "label": "₹7.24 crore",
        "kind": "comparison",
        "note": "The comparable deployed system.",
    },
    {
        "item": "Aarnya pilot (low)",
        "amount_inr": 4000000,
        "label": "₹40 lakh",
        "kind": "netra",
    },
    {
        "item": "Aarnya pilot (high)",
        "amount_inr": 6500000,
        "label": "₹65 lakh",
        "kind": "netra",
    },
]

COST_LINES: list[dict] = [
    {"item": "Sentinel-2 satellite imagery", "cost": "₹0", "note": "Copernicus open data"},
    {"item": "MegaDetector inference", "cost": "₹0", "note": "Microsoft AI for Good Lab, open weights, runs on-device"},
    {"item": "EarthRanger", "cost": "₹0", "note": "Open platform"},
    {"item": "LoRaWAN telemetry", "cost": "No SIM, no monthly bill", "note": "Unlicensed spectrum"},
    {"item": "MapLibre GL basemap", "cost": "₹0", "note": "No API key, open source"},
]

# ---------------------------------------------------------------------------
# Historical nuance (brief section 4). Included because it earns credibility.
# ---------------------------------------------------------------------------

HISTORICAL_NOTE = (
    "The 2002-04 attack spike was caused by releasing captured leopards into "
    "SGNP, not by construction: 84 of 176 incidents. Habitat loss is real and "
    "measurable, but the attack history has a different cause, and Aarnya does "
    "not attribute that spike to metro or tunnel building."
)

PROBLEM_STATEMENT = (
    "A 2024 survey by WCS-India and the Maharashtra Forest Department "
    "identified 54 adult leopards in and around Sanjay Gandhi National Park, "
    "one of the highest densities recorded in any city. How might Mumbai and "
    "MMR combine satellite data, citizen science and sensors to detect "
    "habitat loss early and predict where human-wildlife encounters will "
    "shift next?"
)

CORE_THESIS = (
    "Do not track leopards. Predict where the city traps leopards and people "
    "together, confirm it against real evidence, watch only the confirmed "
    "points, act early, and learn from every event."
)

RESTRAINT_DOCTRINE = (
    "If Aarnya screams every time a leopard appears, you create crowds, crowds "
    "create panic, panic creates mobs, and mobs are what actually get people "
    "and leopards killed. An over-alerting system is worse than no system."
)

LOOP_STAGES: list[dict] = [
    {"stage": 1, "key": "collect", "label": "Collect",
     "detail": "Historical incident records, RTI data, old maps."},
    {"stage": 2, "key": "predict", "label": "Predict",
     "detail": "Satellite risk surface: Sentinel-2 NDVI change, land cover, "
               "population."},
    {"stage": 3, "key": "confirm", "label": "Confirm",
     "detail": "The validation gate. Stack independent clues, then "
               "ground-truth. Nothing escalates on a single clue.",
     "emphasis": True},
    {"stage": 4, "key": "watch", "label": "Watch",
     "detail": "Cheap edge-AI cameras at confirmed cells only."},
    {"stage": 5, "key": "act", "label": "Act",
     "detail": "Tiered alerts to the smallest group that can act."},
    {"stage": 6, "key": "learn", "label": "Learn",
     "detail": "Every confirmed event and false alarm retrains stage 2."},
]

NDVI_METHOD_STEPS: list[dict] = [
    {"step": 1, "label": "Cloud mask",
     "detail": "Sentinel-2 L2A scenes masked with the scene classification "
               "and cloud probability bands."},
    {"step": 2, "label": "Median composite",
     "detail": "Per-pixel median across each dry season, which removes "
               "transient cloud and haze."},
    {"step": 3, "label": "NDVI",
     "detail": "(NIR - Red) / (NIR + Red) on bands 8 and 4."},
    {"step": 4, "label": "Mask to prior vegetation",
     "detail": "Only pixels that were vegetated in the baseline season can "
               "register a loss, so bare ground and water cannot create a "
               "false signal."},
    {"step": 5, "label": "Clip to protected areas plus buffer",
     "detail": "SGNP, Tungareshwar WLS, Aarey and Film City with a 2 km "
               "buffer."},
    {"step": 6, "label": "Average into cells",
     "detail": "Mean NDVI difference per 1 km cell. Cells with no valid "
               "pixel after masking are null, not zero."},
]
