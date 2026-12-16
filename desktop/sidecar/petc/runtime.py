"""Runtime profile and DO 2023-008 guardrails."""
from __future__ import annotations

import os
from dataclasses import dataclass


PROFILES = {"dev", "accreditation-demo", "production"}
READING_CAPTURE_TIMEOUT_SECONDS = 5.0
STALE_RESULT_TTL_SECONDS = 120
FAILED_RETEST_LOCK_SECONDS = 3600
IMAGE_UPLOAD_GRACE_SECONDS = 3600
REPRINT_WINDOW_DAYS = 62


class ProductionConfigError(RuntimeError):
    """Raised when production is configured with demo or placeholder settings."""


def profile(configured_profile: str | None = None) -> str:
    value = (configured_profile or os.environ.get("PETC_PROFILE", "dev")).strip().lower() or "dev"
    if value not in PROFILES:
        raise ProductionConfigError(
            f"PETC_PROFILE must be one of {sorted(PROFILES)}; got {value!r}"
        )
    return value


def is_production() -> bool:
    # The service puts the properties profile here after loading it.  This is
    # not an identity setting and avoids every caller carrying RuntimeConfig.
    return profile(os.environ.get("PETC_RUNTIME_PROFILE")) == "production"


def allow_mock_paths() -> bool:
    return profile(os.environ.get("PETC_RUNTIME_PROFILE")) in {"dev", "accreditation-demo"}


def is_placeholder_secret(value: str | None) -> bool:
    if value is None:
        return True
    normalized = value.strip().lower()
    return normalized in {
        "",
        "dev-insecure-key",
        "changeme",
        "change-me",
        "placeholder",
        "secret",
        "test",
    }


@dataclass(frozen=True)
class RuntimeConfig:
    profile: str
    analyzer: str
    camera: str
    printer: str
    gov_mock: bool
    enforce_hardware: bool
    cloud_url: str
    center_id: str
    cloud_key: str


def validate_desktop_startup_config(config: dict, *, check_hardware: bool = True) -> RuntimeConfig:
    runtime = RuntimeConfig(
        profile=profile(str(config.get("profile", "")) or None),
        analyzer=str(config.get("analyzer", "")),
        camera=str(config.get("camera", "")),
        printer=str(config.get("printer", "")),
        gov_mock=bool(config.get("gov_mock")),
        enforce_hardware=bool(config.get("enforce_hardware", True)),
        cloud_url=str(config.get("cloud_url", "")).strip(),
        center_id=str(config.get("expected_center", config.get("center_id", ""))).strip(),
        cloud_key=str(config.get("cloud_key", "")).strip(),
    )
    if runtime.profile != "production":
        return runtime

    errors: list[str] = []
    if check_hardware and runtime.enforce_hardware:
        if runtime.gov_mock:
            errors.append("Government simulation must be disabled for production")
        if runtime.analyzer == "mock":
            errors.append("PETC_ANALYZER must use a real analyzer adapter")
        if runtime.camera == "mock":
            errors.append("PETC_CAMERA must use a real camera adapter")
        # CECs are rendered as A4 PDFs and handed to the Windows default
        # printer.  A legacy serial/thermal printer adapter therefore must
        # not make a commissioned workstation non-compliant or block a test.
        # Keep the configured value for backwards compatibility with older
        # receipt integrations, but do not use it as a production gate.
    if not runtime.cloud_url or "localhost" in runtime.cloud_url or "127.0.0.1" in runtime.cloud_url:
        errors.append("PETC_CLOUD_URL must point to the authorized cloud endpoint")
    if runtime.center_id in {"", "dev-center", "mock-center"}:
        errors.append("petc.expected.center must be an issued PETC center identifier")
    if is_placeholder_secret(runtime.cloud_key):
        errors.append("PETC_CLOUD_KEY must be an issued non-placeholder center key")
    if errors:
        raise ProductionConfigError("Production profile is not compliant: " + "; ".join(errors))
    return runtime
