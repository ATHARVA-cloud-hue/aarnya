"""
Alert channels (build brief section 9).

Three layers behind one interface, in order of preference:

  1. WhatsApp Business Cloud API (Meta Graph) -- real broadcast to ward-level
     groups, credentials from the environment.
  2. Twilio WhatsApp -- an alternative provider behind the same interface.
  3. `https://wa.me/?text=...` deep link -- the always-available fallback. It
     opens a real chat with the message pre-filled so an operator reviews it
     before sending.

Plus SMS via Twilio, for households without a smartphone.

Two rules are enforced here rather than left to the caller:

  * **Nothing auto-sends.** `dispatch()` refuses unless it is handed an
    explicit operator confirmation. The API exposes composing and confirming
    as two separate calls.
  * **A delivery is never claimed unless a provider accepted it.** The deep
    link reports `prepared`, not `sent`, because at that point nothing has
    gone anywhere -- a human still has to press send. Calling that "sent"
    would be the most dangerous lie this system could tell.
"""

from __future__ import annotations

import urllib.parse
from dataclasses import dataclass, field
from typing import Protocol

from . import config


class AutoSendRefused(RuntimeError):
    """Raised when a dispatch is attempted without operator confirmation."""


@dataclass
class DispatchResult:
    """
    The outcome of one dispatch attempt on one channel.

    ``status`` is one of:
      logged    -- deliberately not sent (GREEN: silence is the response)
      prepared  -- a deep link was generated; a human must still send it
      sent      -- a provider accepted the message
      failed    -- a provider rejected it, or the channel errored
    """

    channel: str
    provider: str
    status: str
    detail: str
    recipients: list[str] = field(default_factory=list)
    link: str | None = None


class AlertChannel(Protocol):
    """The swappable provider interface."""

    name: str
    provider: str

    def configured(self) -> bool: ...

    def send(
        self, message: str, recipients: list[str]
    ) -> DispatchResult: ...


# ---------------------------------------------------------------------------
# 1. WhatsApp Business Cloud API
# ---------------------------------------------------------------------------


class WhatsAppCloudChannel:
    name = "whatsapp"
    provider = "whatsapp_cloud"

    def configured(self) -> bool:
        return bool(config.WHATSAPP_TOKEN and config.WHATSAPP_PHONE_ID)

    def send(self, message: str, recipients: list[str]) -> DispatchResult:
        if not self.configured():
            return DispatchResult(
                channel=self.name,
                provider=self.provider,
                status="failed",
                detail=(
                    "WhatsApp Cloud API is not configured. Set WHATSAPP_TOKEN "
                    "and WHATSAPP_PHONE_ID in .env."
                ),
                recipients=recipients,
            )

        import httpx  # imported lazily so the API starts without it

        url = (
            f"https://graph.facebook.com/{config.WHATSAPP_API_VERSION}/"
            f"{config.WHATSAPP_PHONE_ID}/messages"
        )
        accepted: list[str] = []
        errors: list[str] = []
        for number in recipients:
            try:
                response = httpx.post(
                    url,
                    headers={
                        "Authorization": f"Bearer {config.WHATSAPP_TOKEN}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "messaging_product": "whatsapp",
                        "to": number,
                        "type": "text",
                        "text": {"body": message},
                    },
                    timeout=15.0,
                )
                if response.status_code < 300:
                    accepted.append(number)
                else:
                    errors.append(f"{number}: HTTP {response.status_code}")
            except Exception as exc:  # network, DNS, TLS
                errors.append(f"{number}: {exc}")

        if accepted and not errors:
            return DispatchResult(
                channel=self.name,
                provider=self.provider,
                status="sent",
                detail=f"Accepted by the Cloud API for {len(accepted)} recipient(s).",
                recipients=accepted,
            )
        if accepted:
            return DispatchResult(
                channel=self.name,
                provider=self.provider,
                status="sent",
                detail=(
                    f"Accepted for {len(accepted)}, failed for "
                    f"{len(errors)}: {'; '.join(errors[:3])}"
                ),
                recipients=accepted,
            )
        return DispatchResult(
            channel=self.name,
            provider=self.provider,
            status="failed",
            detail="; ".join(errors[:4]) or "No recipients.",
            recipients=recipients,
        )


# ---------------------------------------------------------------------------
# 2. Twilio (WhatsApp or SMS)
# ---------------------------------------------------------------------------


class TwilioChannel:
    def __init__(self, mode: str = "whatsapp") -> None:
        self.mode = mode
        self.name = mode
        self.provider = f"twilio_{mode}"

    def _from(self) -> str | None:
        return (
            config.TWILIO_WHATSAPP_FROM
            if self.mode == "whatsapp"
            else config.TWILIO_SMS_FROM
        )

    def configured(self) -> bool:
        return bool(
            config.TWILIO_ACCOUNT_SID
            and config.TWILIO_AUTH_TOKEN
            and self._from()
        )

    def send(self, message: str, recipients: list[str]) -> DispatchResult:
        if not self.configured():
            return DispatchResult(
                channel=self.name,
                provider=self.provider,
                status="failed",
                detail=(
                    "Twilio is not configured. Set TWILIO_ACCOUNT_SID, "
                    "TWILIO_AUTH_TOKEN and the matching from-number in .env."
                ),
                recipients=recipients,
            )

        import httpx

        prefix = "whatsapp:" if self.mode == "whatsapp" else ""
        url = (
            "https://api.twilio.com/2010-04-01/Accounts/"
            f"{config.TWILIO_ACCOUNT_SID}/Messages.json"
        )
        accepted: list[str] = []
        errors: list[str] = []
        for number in recipients:
            try:
                response = httpx.post(
                    url,
                    auth=(
                        config.TWILIO_ACCOUNT_SID or "",
                        config.TWILIO_AUTH_TOKEN or "",
                    ),
                    data={
                        "From": f"{prefix}{self._from()}",
                        "To": f"{prefix}{number}",
                        "Body": message,
                    },
                    timeout=15.0,
                )
                if response.status_code < 300:
                    accepted.append(number)
                else:
                    errors.append(f"{number}: HTTP {response.status_code}")
            except Exception as exc:
                errors.append(f"{number}: {exc}")

        if accepted:
            return DispatchResult(
                channel=self.name,
                provider=self.provider,
                status="sent",
                detail=f"Accepted by Twilio for {len(accepted)} recipient(s).",
                recipients=accepted,
            )
        return DispatchResult(
            channel=self.name,
            provider=self.provider,
            status="failed",
            detail="; ".join(errors[:4]) or "No recipients.",
            recipients=recipients,
        )


# ---------------------------------------------------------------------------
# 3. wa.me deep link -- always available
# ---------------------------------------------------------------------------


class DeepLinkChannel:
    name = "whatsapp"
    provider = "wa_me_link"

    def configured(self) -> bool:
        # Always available: it needs no account and no credentials.
        return True

    def send(self, message: str, recipients: list[str]) -> DispatchResult:
        return DispatchResult(
            channel=self.name,
            provider=self.provider,
            status="prepared",
            detail=(
                "Deep link generated. The message is pre-filled for review; "
                "an operator must press send in WhatsApp. Nothing has been "
                "delivered yet."
            ),
            recipients=recipients,
            link=deep_link(message),
        )


def deep_link(message: str, phone: str | None = None) -> str:
    """Build a `wa.me` URL with the message pre-filled and URL-encoded."""
    text = urllib.parse.quote(message, safe="")
    if phone:
        digits = "".join(ch for ch in phone if ch.isdigit())
        return f"https://wa.me/{digits}?text={text}"
    return f"https://wa.me/?text={text}"


# ---------------------------------------------------------------------------
# Selection and dispatch
# ---------------------------------------------------------------------------

WHATSAPP_CLOUD = WhatsAppCloudChannel()
TWILIO_WHATSAPP = TwilioChannel("whatsapp")
TWILIO_SMS = TwilioChannel("sms")
DEEP_LINK = DeepLinkChannel()


def select_channel(preferred: str = "auto") -> AlertChannel:
    """
    Pick a provider, honouring the brief's order of preference.

    "auto" walks the list and returns the first configured provider, falling
    back to the deep link, which always works. An explicit provider name is
    honoured even if unconfigured, so the UI can show exactly why it failed
    rather than silently substituting another.
    """
    if preferred == "whatsapp_cloud":
        return WHATSAPP_CLOUD
    if preferred == "twilio_whatsapp":
        return TWILIO_WHATSAPP
    if preferred in ("sms", "twilio_sms"):
        return TWILIO_SMS
    if preferred == "wa_me_link":
        return DEEP_LINK

    for channel in (WHATSAPP_CLOUD, TWILIO_WHATSAPP):
        if channel.configured():
            return channel
    return DEEP_LINK


def channel_status() -> list[dict]:
    """What the operator sees on /alerts: which providers are actually usable."""
    return [
        {
            "provider": WHATSAPP_CLOUD.provider,
            "label": "WhatsApp Business Cloud API",
            "channel": "whatsapp",
            "configured": WHATSAPP_CLOUD.configured(),
            "note": "Real broadcast to ward groups. Needs WHATSAPP_TOKEN and "
                    "WHATSAPP_PHONE_ID.",
        },
        {
            "provider": TWILIO_WHATSAPP.provider,
            "label": "Twilio WhatsApp",
            "channel": "whatsapp",
            "configured": TWILIO_WHATSAPP.configured(),
            "note": "Alternative provider behind the same interface.",
        },
        {
            "provider": TWILIO_SMS.provider,
            "label": "Twilio SMS",
            "channel": "sms",
            "configured": TWILIO_SMS.configured(),
            "note": "Fallback for households without a smartphone.",
        },
        {
            "provider": DEEP_LINK.provider,
            "label": "wa.me deep link",
            "channel": "whatsapp",
            "configured": True,
            "note": "Always available. Opens WhatsApp with the message "
                    "pre-filled; the operator presses send.",
        },
    ]


def dispatch(
    message: str,
    recipients: list[str],
    tier: str,
    confirmed_by: str | None,
    preferred: str = "auto",
) -> DispatchResult:
    """
    Send one alert. Requires an operator.

    GREEN never sends: the doctrine is that silence is the correct response,
    so it is logged and nothing goes out.
    """
    if not confirmed_by:
        raise AutoSendRefused(
            "No message is sent without an operator confirming it. "
            "Confirm the alert first."
        )

    if tier == "green":
        return DispatchResult(
            channel="none",
            provider="none",
            status="logged",
            detail=(
                "GREEN is logged only and never notified. A leopard deep "
                "inside the park is normal; silence is the correct response."
            ),
            recipients=[],
        )

    channel = select_channel(preferred)
    return channel.send(message, recipients)
