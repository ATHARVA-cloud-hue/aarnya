"""
Camera-trap detection interface.

The real pipeline is MegaDetector v5 (Microsoft AI for Good Lab) running
on-device at the camera pole: a frame is classified as animal / person /
vehicle / empty, and only an animal crop is ever transmitted. No footage of a
person leaves the pole, which is what makes a camera network on public paths
acceptable to put up at all.

**It is not running here.** MegaDetector needs PyTorch, and the same Windows
Application Control policy that blocks pandas, pyproj and scipy on this machine
blocks the Torch wheels. That is a system security policy, not a missing
dependency, and it is not ours to work around.

So this module does two things:

1. Defines the interface a detector must satisfy (`Detector`), and the real
   `MegaDetectorRunner` behind the `NETRA_MEGADETECTOR` feature flag. On a
   machine without the policy, setting that flag and installing torch +
   `PytorchWildlife` makes the real path live with no other change.

2. Provides `StubDetector`, which accepts a frame, records it, and returns a
   result whose `status` is `"not_run"` and whose `detections` list is
   **always empty**. It never invents a box, a species or a confidence.

The distinction matters more than it might look. A fabricated detection on
this screen would be the same offence as a fabricated incident: it would put a
leopard somewhere one has not been seen, and somebody would act on it.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol

from . import config

#: Frame classes MegaDetector v5 emits. Listed so the UI can describe the real
#: pipeline accurately while reporting that it did not run.
CATEGORIES = ("animal", "person", "vehicle", "empty")

#: What the real runner would need. Checked, reported, never silently retried.
REAL_REQUIREMENTS = (
    "torch >= 2.0",
    "torchvision",
    "PytorchWildlife (MegaDetector v5 weights, ~250 MB)",
)

BLOCK_REASON = (
    "MegaDetector is not running on this machine. It requires PyTorch, and "
    "Windows Application Control blocks the compiled Torch wheels here - the "
    "same policy that blocks pandas, pyproj and scipy. This is a system "
    "security policy, not a missing install, and it reproduces in a clean "
    "virtual environment."
)


@dataclass
class Detection:
    """One detected animal. Only ever produced by a real model run."""

    category: str
    confidence: float
    bbox: tuple[float, float, float, float]


@dataclass
class DetectionResult:
    """
    The outcome of asking the detector about one frame.

    `status` is the field the UI keys off, and it has exactly three values:

      run      - a real model ran and these detections are its output
      not_run  - no model ran; `detections` is empty and `reason` says why
      failed   - a real model was attempted and errored
    """

    status: str
    frame_id: str
    detections: list[Detection] = field(default_factory=list)
    model: str | None = None
    reason: str | None = None
    runtime_ms: int | None = None

    def as_dict(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "frame_id": self.frame_id,
            "model": self.model,
            "reason": self.reason,
            "runtime_ms": self.runtime_ms,
            "detection_count": len(self.detections),
            "detections": [
                {
                    "category": d.category,
                    "confidence": round(d.confidence, 4),
                    "bbox": list(d.bbox),
                }
                for d in self.detections
            ],
            # Explicit, so no client can mistake an empty list for "nothing
            # was in the frame" when the truth is "nothing looked at it".
            "inference_ran": self.status == "run",
        }


class Detector(Protocol):
    name: str

    def available(self) -> tuple[bool, str | None]:
        """(usable, reason-if-not). Never raises."""
        ...

    def detect(self, image_path: Path) -> DetectionResult:
        ...


class StubDetector:
    """
    Records the frame and returns `not_run`. Produces no detections, ever.

    This is not a mock that pretends: it is an honest refusal with the reason
    attached, which is what the brief's "mark pending feeds as pending" rule
    means when applied to a model rather than to a dataset.
    """

    name = "stub"

    def available(self) -> tuple[bool, str | None]:
        return False, BLOCK_REASON

    def detect(self, image_path: Path) -> DetectionResult:
        frame_id = _frame_id(image_path)
        return DetectionResult(
            status="not_run",
            frame_id=frame_id,
            detections=[],
            model=None,
            reason=BLOCK_REASON,
        )


class MegaDetectorRunner:
    """
    The real path, behind the `NETRA_MEGADETECTOR` feature flag.

    Imports are deliberately inside the methods: on this machine the import
    itself raises an ImportError from the Application Control policy, and the
    API must still start.
    """

    name = "megadetector-v5"

    def available(self) -> tuple[bool, str | None]:
        if not config.MEGADETECTOR_ENABLED:
            return False, (
                "MegaDetector is disabled. Set NETRA_MEGADETECTOR=1 on a "
                "machine where the Torch wheels load."
            )
        try:  # pragma: no cover - cannot execute under the policy
            import torch  # noqa: F401
            from PytorchWildlife.models import detection as pw_detection  # noqa: F401
        except Exception as exc:  # noqa: BLE001
            return False, f"{BLOCK_REASON} (import error: {exc})"
        return True, None

    def detect(self, image_path: Path) -> DetectionResult:  # pragma: no cover
        usable, reason = self.available()
        frame_id = _frame_id(image_path)
        if not usable:
            return DetectionResult(
                status="not_run", frame_id=frame_id, reason=reason
            )
        import time

        from PytorchWildlife.data import transforms as pw_trans
        from PytorchWildlife.models import detection as pw_detection

        started = time.monotonic()
        try:
            model = pw_detection.MegaDetectorV5(device="cpu", pretrained=True)
            transform = pw_trans.MegaDetector_v5_Transform(
                target_size=model.IMAGE_SIZE, stride=model.STRIDE
            )
            raw = model.single_image_detection(
                str(image_path), img_path=str(image_path), transform=transform
            )
        except Exception as exc:  # noqa: BLE001
            return DetectionResult(
                status="failed",
                frame_id=frame_id,
                model=self.name,
                reason=str(exc),
            )

        detections: list[Detection] = []
        result = raw.get("detections")
        for box, score, label in zip(
            getattr(result, "xyxy", []),
            getattr(result, "confidence", []),
            getattr(result, "class_id", []),
        ):
            index = int(label)
            category = CATEGORIES[index] if index < len(CATEGORIES) else "animal"
            # Privacy rule: a person or vehicle box is counted but its crop is
            # never retained or returned.
            if category != "animal":
                continue
            detections.append(
                Detection(
                    category=category,
                    confidence=float(score),
                    bbox=tuple(float(v) for v in box),  # type: ignore[arg-type]
                )
            )

        return DetectionResult(
            status="run",
            frame_id=frame_id,
            detections=detections,
            model=self.name,
            runtime_ms=int((time.monotonic() - started) * 1000),
        )


def _frame_id(image_path: Path) -> str:
    """Content hash, so the same frame uploaded twice has the same id."""
    digest = hashlib.sha256()
    try:
        with image_path.open("rb") as handle:
            for chunk in iter(lambda: handle.read(65536), b""):
                digest.update(chunk)
    except OSError:
        digest.update(image_path.name.encode())
    return digest.hexdigest()[:16]


def active_detector() -> Detector:
    """The real runner when the flag is on and importable, else the stub."""
    if config.MEGADETECTOR_ENABLED:
        runner = MegaDetectorRunner()
        usable, _ = runner.available()
        if usable:
            return runner
    return StubDetector()


def detector_status() -> dict[str, Any]:
    """What the UI needs to state the situation accurately."""
    runner = active_detector()
    usable, reason = runner.available()
    return {
        "model": "MegaDetector v5",
        "vendor": "Microsoft AI for Good Lab",
        "licence": "MIT",
        "cost": 0,
        "runs_on_device": True,
        "active_detector": runner.name,
        "inference_available": usable,
        "reason": reason,
        "feature_flag": "NETRA_MEGADETECTOR",
        "feature_flag_set": config.MEGADETECTOR_ENABLED,
        "requirements": list(REAL_REQUIREMENTS),
        "categories": list(CATEGORIES),
    }
