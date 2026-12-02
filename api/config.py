"""
API configuration.

Credentials are read from the environment, optionally seeded from a local
`.env` file that is never committed (build brief sections 9 and 13). Nothing
here has a default that would make Aarnya appear to have messaging credentials
it does not have: if a provider is unconfigured, it reports itself
unconfigured and the dispatch falls back to the deep link, which an operator
sends by hand.
"""

from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = ROOT / "data" / "processed" / "netra.sqlite"
UPLOAD_DIR = ROOT / "data" / "uploads"
ENV_FILE = ROOT / ".env"


def load_env(path: Path = ENV_FILE) -> None:
    """
    Minimal .env loader.

    Deliberately tiny and dependency-free: it reads `KEY=value` lines, ignores
    comments and blanks, and never overwrites a variable already set in the
    real environment, so a deployment's own configuration always wins.
    """
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


load_env()


def _get(name: str) -> str | None:
    value = os.environ.get(name, "").strip()
    return value or None


# --- WhatsApp Business Cloud API (Meta Graph) -------------------------------
WHATSAPP_TOKEN = _get("WHATSAPP_TOKEN")
WHATSAPP_PHONE_ID = _get("WHATSAPP_PHONE_ID")
WHATSAPP_API_VERSION = os.environ.get("WHATSAPP_API_VERSION", "v21.0")

# --- Twilio (WhatsApp and SMS) ---------------------------------------------
TWILIO_ACCOUNT_SID = _get("TWILIO_ACCOUNT_SID")
TWILIO_AUTH_TOKEN = _get("TWILIO_AUTH_TOKEN")
TWILIO_WHATSAPP_FROM = _get("TWILIO_WHATSAPP_FROM")
TWILIO_SMS_FROM = _get("TWILIO_SMS_FROM")

# --- MegaDetector ------------------------------------------------------------
# Feature flag for the real camera-trap model. Off by default: the weights and
# the PyTorch wheels are not available on every machine, and a stub result is
# labelled as a stub rather than passed off as a detection.
MEGADETECTOR_ENABLED = os.environ.get(
    "NETRA_MEGADETECTOR", ""
).strip().lower() in ("1", "true", "yes", "on")

CORS_ORIGINS = [
    o.strip()
    for o in os.environ.get(
        "NETRA_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173",
    ).split(",")
    if o.strip()
]

OPERATOR_DEFAULT = os.environ.get("NETRA_OPERATOR", "duty.officer")
