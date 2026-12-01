"""
Pydantic v2 models -- the API contract shared with the frontend.

These mirror the Zod schemas in `web/src/lib/`, which validate the same
payloads at runtime on the client. Optional fields are modelled as nullable
rather than defaulted, because a null in this system is information: four
cells genuinely have no NDVI measurement, and two of the three escalation
triggers genuinely have no data at all.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

Tier = Literal["green", "yellow", "orange", "red"]
ReportStatus = Literal["unverified", "verified", "rejected"]


class Cell(BaseModel):
    cell_id: str
    grid_ref: str
    lon: float
    lat: float
    pop: float | None = None
    people: float | None = None
    forest: float | None = None
    builtup: float | None = None
    slope: float | None = None
    ndvi_loss: float | None = None
    ndvi_missing: bool
    interface: float | None = None
    exposure: float | None = None
    exposure_partial: bool
    exposure_rank: int | None = None
    resistance: float | None = None
    tier: Tier
    tier_label: str
    trigger_habitat: bool | None = None
    trigger_presence: bool | None = None
    trigger_reports: bool | None = None
    nearest_locality: str | None = None
    nearest_locality_km: float | None = None
    nearest_incident: str | None = None
    nearest_incident_place: str | None = None
    nearest_incident_km: float | None = None


class AlertDraftRequest(BaseModel):
    """Compose a draft. Composing never sends anything."""

    tier: Tier
    cell_id: str | None = None
    locality: str | None = None
    message: str | None = Field(
        default=None,
        description="Operator-edited message. Omit to use the tier template.",
    )
    operator: str | None = None


class AlertConfirmRequest(BaseModel):
    """
    Confirm and dispatch a draft.

    `operator` is required and must be a real name or identifier: the audit
    trail has to record who authorised the message.
    """

    operator: str = Field(min_length=2, max_length=120)
    provider: str = "auto"
    recipients: list[str] = Field(default_factory=list)
    reason: str | None = None

    @field_validator("operator")
    @classmethod
    def _operator_not_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("an operator name is required to dispatch")
        return cleaned


class Alert(BaseModel):
    id: int
    public_id: str
    created_at: str
    tier: Tier
    cell_id: str | None = None
    locality: str | None = None
    message: str
    status: str
    operator: str | None = None
    confirmed_at: str | None = None
    reason: str | None = None


class DispatchEntry(BaseModel):
    id: int
    alert_id: int | None = None
    dispatched_at: str
    tier: Tier
    cell_id: str | None = None
    locality: str | None = None
    channel: str
    provider: str
    recipients: str
    operator: str
    status: str
    detail: str | None = None
    message: str


class RecipientGroup(BaseModel):
    id: int
    tier: Tier
    name: str
    channel: str
    target: str | None = None
    enabled: bool


class AuditEntry(BaseModel):
    id: int
    at: str
    actor: str
    action: str
    subject: str | None = None
    detail: str | None = None


class ThresholdUpdate(BaseModel):
    """Runtime threshold tuning from /admin."""

    values: dict[str, float]
    operator: str = Field(min_length=2, max_length=120)


class ReportCreate(BaseModel):
    kind: Literal["sighting", "pugmark", "livestock_kill", "pet_kill", "scat"]
    lat: float
    lon: float
    locality: str | None = None
    description: str | None = None
    reporter: str | None = None
    channel: str = "web"


class Report(BaseModel):
    id: int
    public_id: str
    created_at: str
    kind: str
    locality: str | None = None
    lat: float
    lon: float
    cell_id: str | None = None
    description: str | None = None
    photo_path: str | None = None
    reporter: str | None = None
    channel: str
    status: ReportStatus
    verified_by: str | None = None
    verified_at: str | None = None
    reject_reason: str | None = None


class ReportVerdict(BaseModel):
    status: Literal["verified", "rejected"]
    volunteer: str = Field(min_length=2, max_length=120)
    reason: str | None = None


class RecipientUpsert(BaseModel):
    """Create or update an alert recipient group (/admin)."""

    tier: Tier
    name: str = Field(min_length=2, max_length=120)
    channel: Literal["whatsapp", "sms", "radio", "email"]
    target: str = Field(min_length=2, max_length=240)
    enabled: bool = True
    operator: str = Field(min_length=2, max_length=120)

    @field_validator("name", "target", "operator")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("must not be blank")
        return v.strip()


class RecomputeRequest(BaseModel):
    """
    Recompute tiers from the tuned thresholds (/admin).

    The shipped BASELINES in the pipeline are never touched: this rewrites the
    `tier` column in the operator database from the tuned percentiles and
    records what changed, so the validation suite still compares the pipeline
    against its own immutable reference.
    """

    operator: str = Field(min_length=2, max_length=120)

    @field_validator("operator")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("must not be blank")
        return v.strip()


class DetectionRequest(BaseModel):
    """Run detection on an already-uploaded frame."""

    upload_id: str = Field(min_length=4, max_length=120)
    station: str | None = None
