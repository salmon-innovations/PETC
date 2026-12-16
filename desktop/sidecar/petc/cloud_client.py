"""
Digiflash cloud client — submission and photo presign calls.

Used by the sidecar's upload route to:
  1. Presign + upload photos to S3 before submission.
  2. POST a test bundle to /api/submissions for cloud-side LTMS processing.
  3. Poll /api/submissions/{id} for the LTMS result.

All outbound calls go through the AWS NAT gateway; the desktop never
contacts LTMS / IRDS directly.

When PETC_CLOUD_URL is unset the module raises CloudUnavailableError on
any call — callers should fall back to the local mock gov client instead.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Optional

import httpx


# Keep legacy states during the cloud migration. An unknown state remains
# non-terminal so a newer cloud response cannot accidentally print a CEC or
# stop local recovery.
SUBMISSION_SUCCESS_STATES = frozenset(("PASSED", "ACCEPTED"))
SUBMISSION_TERMINAL_STATES = frozenset((
    "PASSED", "ACCEPTED", "FAILED_EVALUATION", "ACTION_REQUIRED",
    "AUTH_BLOCKED", "DEAD", "REJECTED",
))
SUBMISSION_NONTERMINAL_STATES = frozenset((
    "PENDING", "IN_FLIGHT", "BLOCKED", "DEFERRED", "RECONCILING",
    "WAITING_FOR_LTMS",
))


# Set once by the sidecar after it loads petc.properties.  The legacy
# environment lookup below is retained only for unit-test/dev invocation of
# this module; the packaged service never supplies cloud identity by env var.
_configured_identity: tuple[str, str] | None = None


def configure_identity(cloud_url: str, cloud_key: str) -> None:
    global _configured_identity
    _configured_identity = (cloud_url.rstrip("/"), cloud_key)


def clear_configured_identity() -> None:
    """Test helper; production callers should configure rather than clear."""
    global _configured_identity
    _configured_identity = None


class CloudUnavailableError(Exception):
    """Raised when the cloud URL is not configured."""


class DailyUploadLimitError(Exception):
    """The lane has no remaining capacity for a new test/CEC today."""

    def __init__(self, detail: str, quota: Optional["LaneQuota"] = None) -> None:
        super().__init__(detail)
        self.quota = quota


@dataclass
class PresignResult:
    s3_key: str
    upload_url: str


@dataclass
class SubmissionCreated:
    submission_id: str
    state: str


@dataclass
class SubmissionStatus:
    # PASSED | FAILED_EVALUATION | ACTION_REQUIRED | DEFERRED |
    # AUTH_BLOCKED | RECONCILING, plus legacy ACCEPTED | REJECTED.
    state: str
    certificate_no: Optional[str]
    ltms_ref_no: Optional[str]
    rejection_reason: Optional[str]
    or_no: Optional[str] = None
    dermalog_token: Optional[str] = None
    valid_from: Optional[str] = None    # ISO date string
    valid_until: Optional[str] = None   # ISO date string

    @property
    def is_terminal(self) -> bool:
        return self.state in SUBMISSION_TERMINAL_STATES

    @property
    def is_success(self) -> bool:
        """Only successful terminal outcomes may produce or print a CEC."""
        return self.state in SUBMISSION_SUCCESS_STATES

    @property
    def is_known_nonterminal(self) -> bool:
        """Whether this state can safely be persisted and polled locally."""
        return self.state in SUBMISSION_NONTERMINAL_STATES


@dataclass
class BillingStatus:
    """Mode-aware center billing, pricing, and identity status."""
    tenant_id: str
    balance_centavos: Optional[int]
    low: bool
    negative: bool
    blocked_count: int
    charge_per_upload_centavos: int
    low_balance_threshold_centavos: Optional[int]
    pricing_updated_at: Optional[str]
    mode: str = "PREPAID"
    current_usage_count: Optional[int] = None
    current_estimate_centavos: Optional[int] = None
    period_start: Optional[str] = None
    next_cutoff: Optional[str] = None
    open_total_centavos: Optional[int] = None
    past_due_total_centavos: Optional[int] = None
    past_due_invoice_count: Optional[int] = None


# Compatibility name retained for existing imports/tests.
WalletStatus = BillingStatus


@dataclass
class LaneProfile:
    """The center/lane identity bound to this desktop credential."""
    tenant_id: str
    # A tenant is the authorization/billing boundary; centerId is the issued
    # operational center identifier printed in CEC-facing payloads.
    center_id: Optional[str]
    center_name: Optional[str]
    lane_id: str
    lane_number: int
    active: bool = True


@dataclass
class LaneQuota:
    """Cloud-authoritative daily lane capacity (Asia/Manila business day)."""
    used: int
    reserved: int
    limit: int
    remaining: int
    business_date: str
    resets_at: Optional[str]

@dataclass
class LtmsTechnician:
    id: str
    full_name: str
    tesda_cert_no: str
    tesda_exp_date: str


@dataclass
class DesktopLogin:
    """Cloud identity plus the short-lived access token held only in memory."""
    user: dict
    access_token: str


class CloudClient:
    """Thin HTTP client for the Digiflash cloud API."""

    def __init__(
        self,
        base_url: str,
        center_key: str,
        timeout: float = 15.0,
    ) -> None:
        self._base = base_url.rstrip("/")
        from .hardware_lock import device_fingerprint
        self._headers = {"X-Center-Key": center_key, "X-PETC-Device-Id": device_fingerprint()}
        self._timeout = timeout

    def _make_sync_client(self, **kwargs) -> httpx.Client:
        """Kept as a seam for deterministic HTTP tests."""
        return httpx.Client(**kwargs)

    # ── photos ────────────────────────────────────────────────────────────

    def presign_photo(
        self,
        test_id: str,
        photo_id: str,
        photo_type: str,
        content_type: str = "image/jpeg",
        sha256: Optional[str] = None,
    ) -> PresignResult:
        """Request a presigned S3 PUT URL for one photo."""
        if not sha256:
            raise ValueError("sha256 is required for DO 2023-008 photo upload evidence")
        resp = self._post("/api/photos/presign", {
            "testId": test_id,
            "photoId": photo_id,
            "photoType": photo_type,
            "contentType": content_type,
            "sha256": sha256,
        })
        return PresignResult(s3_key=resp["s3Key"], upload_url=resp["uploadUrl"])

    def upload_photo(self, upload_url: str, data: bytes, content_type: str = "image/jpeg") -> None:
        """PUT photo bytes directly to S3 using the presigned URL."""
        with httpx.Client(timeout=60.0) as client:
            r = client.put(upload_url, content=data, headers={"Content-Type": content_type})
            r.raise_for_status()

    def login_desktop_user(self, email: str, password: str) -> DesktopLogin:
        """Authenticate a cloud-provisioned operator for this issued center key."""
        with self._make_sync_client(timeout=self._timeout) as client:
            response = client.post(
                f"{self._base}/api/auth/desktop-login",
                headers=self._headers,
                json={"email": email, "password": password},
            )
            response.raise_for_status()
            body = response.json()
        user = body.get("user")
        access_token = body.get("accessToken")
        if (
            not isinstance(user, dict)
            or not isinstance(access_token, str)
            or not access_token
            or not all(user.get(field) for field in ("id", "email", "fullName", "role"))
        ):
            raise CloudUnavailableError("Cloud login response is incomplete")
        return DesktopLogin(user=user, access_token=access_token)

    def update_desktop_profile(self, access_token: str, email: str, full_name: str) -> DesktopLogin:
        """Update the signed-in cloud user; no cloud credential is written to SQLite."""
        with self._make_sync_client(timeout=self._timeout) as client:
            response = client.put(
                f"{self._base}/api/auth/me",
                headers=self._authenticated_headers(access_token),
                json={"email": email, "fullName": full_name},
            )
            response.raise_for_status()
            body = response.json()
        user = body.get("user")
        updated_access_token = body.get("accessToken")
        if (
            not isinstance(user, dict)
            or not isinstance(updated_access_token, str)
            or not updated_access_token
            or not all(user.get(field) for field in ("id", "email", "fullName", "role"))
        ):
            raise CloudUnavailableError("Cloud profile response is incomplete")
        return DesktopLogin(user=user, access_token=updated_access_token)

    def change_desktop_password(self, access_token: str, current_password: str, new_password: str) -> None:
        """Change the cloud password while keeping password hashes out of SQLite."""
        with self._make_sync_client(timeout=self._timeout) as client:
            response = client.post(
                f"{self._base}/api/auth/me/change-password",
                headers=self._authenticated_headers(access_token),
                json={"currentPassword": current_password, "newPassword": new_password},
            )
            response.raise_for_status()

    # ── submissions ───────────────────────────────────────────────────────

    def create_submission(self, center_id: str, test_id: str, payload: dict, *,
                          reconciliation_replay: bool = False,
                          reconciliation_note: str | None = None) -> SubmissionCreated:
        """Enqueue the test bundle for cloud-side LTMS submission."""
        # The authenticated lane credential is authoritative.  centerId is
        # retained only for pre-lane cloud compatibility and omitted for a
        # lane-aware installation.
        body = {
            "testId": test_id,
            "payload": payload,
        }
        if center_id:
            body["centerId"] = center_id
        if reconciliation_replay:
            body["reconciliationReplay"] = True
            body["reconciliationNote"] = reconciliation_note or ""
        try:
            resp = self._post("/api/submissions", body)
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code not in (409, 422, 429):
                raise
            try:
                error = exc.response.json()
            except ValueError:
                error = {}
            if error.get("code") != "LANE_DAILY_UPLOAD_LIMIT_REACHED":
                raise
            quota_data = error.get("quota") or error
            quota = _lane_quota_from_body(quota_data) if quota_data else None
            raise DailyUploadLimitError(
                error.get("message") or "This lane has reached its daily upload limit.", quota
            ) from exc
        return SubmissionCreated(
            submission_id=resp["submissionId"],
            state=resp["state"],
        )

    def get_submission(self, submission_id: str) -> SubmissionStatus:
        """Poll the current state of a queued submission."""
        with httpx.Client(timeout=self._timeout) as client:
            r = client.get(
                f"{self._base}/api/submissions/{submission_id}",
                headers=self._headers,
            )
            r.raise_for_status()
            body = r.json()
        return SubmissionStatus(
            state=body["state"],
            certificate_no=body.get("certificateNo"),
            ltms_ref_no=body.get("ltmsRefNo"),
            rejection_reason=body.get("rejectionReason"),
            or_no=body.get("orNo"),
            dermalog_token=body.get("dermalogToken"),
            valid_from=body.get("validFrom"),
            valid_until=body.get("validUntil"),
        )

    # ── wallet ───────────────────────────────────────────────────────────

    def get_wallet(self) -> "BillingStatus":
        """This center's mode-aware billing status. Cloud scopes it by API key."""
        with httpx.Client(timeout=self._timeout) as client:
            r = client.get(f"{self._base}/api/billing/me", headers=self._headers)
            r.raise_for_status()
            body = r.json()
        return BillingStatus(
            tenant_id=body["tenantId"],
            balance_centavos=body.get("balanceCentavos"),
            low=body.get("low") or False,
            negative=body.get("negative") or False,
            blocked_count=body.get("blockedCount") or 0,
            charge_per_upload_centavos=body["chargePerUploadCentavos"],
            low_balance_threshold_centavos=body.get("lowBalanceThresholdCentavos"),
            pricing_updated_at=body.get("pricingUpdatedAt"),
            mode=body["mode"],
            current_usage_count=body.get("currentUsageCount"),
            current_estimate_centavos=body.get("currentEstimateCentavos"),
            period_start=body.get("periodStart"),
            next_cutoff=body.get("nextCutoff"),
            open_total_centavos=body.get("openTotalCentavos"),
            past_due_total_centavos=body.get("pastDueTotalCentavos"),
            past_due_invoice_count=body.get("pastDueInvoiceCount"),
        )

    def create_topup(self, amount_centavos: int, client_request_id: str) -> dict:
        return self._post("/api/billing/me/topups", {
            "amountCentavos": amount_centavos,
            "clientRequestId": client_request_id,
        })

    def get_topup(self, topup_id: str) -> dict:
        return self._get(f"/api/billing/me/topups/{topup_id}")

    def get_invoices(self, limit: int = 20) -> list[dict]:
        return self._get(f"/api/billing/me/invoices?limit={max(1, min(limit, 100))}")

    def get_invoice(self, invoice_id: str) -> dict:
        return self._get(f"/api/billing/me/invoices/{invoice_id}")

    # ── lane identity and daily capacity ─────────────────────────────────

    def get_lane_profile(self) -> LaneProfile:
        """Authenticated center/lane identity for this desktop installation."""
        with httpx.Client(timeout=self._timeout) as client:
            r = client.get(f"{self._base}/api/lanes/me", headers=self._headers)
            r.raise_for_status()
            body = r.json()
        return LaneProfile(
            tenant_id=body["tenantId"],
            center_id=body.get("centerId"),
            center_name=body.get("centerName"),
            lane_id=body["laneId"],
            lane_number=int(body["laneNumber"]),
            active=body.get("active", True),
        )

    def get_lane_quota(self) -> LaneQuota:
        """Today's capacity after accepted CECs and active reservations."""
        with httpx.Client(timeout=self._timeout) as client:
            r = client.get(f"{self._base}/api/lanes/me/quota", headers=self._headers)
            r.raise_for_status()
            body = r.json()
        return _lane_quota_from_body(body)

    def consume_retest_lock_release(self, plate_number: str) -> bool:
        """Consume one cloud-authorized, lane-bound failed-test lock release."""
        with self._make_sync_client(timeout=self._timeout) as client:
            response = client.post(
                f"{self._base}/api/lanes/me/retest-lock-releases/{plate_number}/consume",
                headers=self._headers,
            )
            response.raise_for_status()
            return bool(response.json().get("released"))

    def get_ltms_technicians(self) -> list[LtmsTechnician]:
        body = self._get("/api/ltms/technicians/me")
        return [LtmsTechnician(item["id"], item["fullName"], item["tesdaCertNo"], item["tesdaExpDate"]) for item in body]

    def unlock_hardware(self, unlock_key: str) -> None:
        self._post("/api/hardware-lock/unlock", {"deviceFingerprint": self._headers["X-PETC-Device-Id"], "unlockKey": unlock_key})

    # ── registry ─────────────────────────────────────────────────────────

    def lookup_vehicle(self, plate: str) -> Optional[dict]:
        """Returns vehicle dict or None if not found."""
        with httpx.Client(timeout=self._timeout) as client:
            r = client.get(
                f"{self._base}/api/registry/vehicle/{plate}",
                headers=self._headers,
            )
            if r.status_code == 404:
                return None
            r.raise_for_status()
            return r.json()

    def lookup_driver(self, license_no: str) -> Optional[dict]:
        """Returns driver dict or None if not found."""
        with httpx.Client(timeout=self._timeout) as client:
            r = client.get(
                f"{self._base}/api/registry/driver/{license_no}",
                headers=self._headers,
            )
            if r.status_code == 404:
                return None
            r.raise_for_status()
            return r.json()

    # ── internal ─────────────────────────────────────────────────────────

    def _post(self, path: str, body: dict) -> dict:
        with httpx.Client(timeout=self._timeout) as client:
            r = client.post(
                f"{self._base}{path}",
                json=body,
                headers=self._headers,
            )
            r.raise_for_status()
            return r.json()

    def _authenticated_headers(self, access_token: str) -> dict[str, str]:
        return {**self._headers, "Authorization": f"Bearer {access_token}"}

    def _get(self, path: str):
        with httpx.Client(timeout=self._timeout) as client:
            r = client.get(f"{self._base}{path}", headers=self._headers)
            r.raise_for_status()
            return r.json()


def get_client() -> CloudClient:
    """
    Build a CloudClient from environment variables.
    Raises CloudUnavailableError if PETC_CLOUD_URL is not set.
    """
    if _configured_identity is not None:
        url, key = _configured_identity
        if not url or not key:
            raise CloudUnavailableError("PETC commissioning is required")
        return CloudClient(base_url=url, center_key=key)
    url = os.environ.get("PETC_CLOUD_URL", "").strip()
    if not url:
        raise CloudUnavailableError(
            "PETC_CLOUD_URL is not set — cloud submission unavailable"
        )
    key = os.environ.get("PETC_CLOUD_KEY", "dev-insecure-key")
    return CloudClient(base_url=url, center_key=key)


def is_available() -> bool:
    """True when PETC_CLOUD_URL is configured."""
    if _configured_identity is not None:
        return bool(_configured_identity[0] and _configured_identity[1])
    return bool(os.environ.get("PETC_CLOUD_URL", "").strip())


def _lane_quota_from_body(body: dict) -> LaneQuota:
    """Accept both the new reservation-aware shape and older quota payloads."""
    used = int(body.get("used", body.get("accepted", 0)))
    reserved = int(body.get("reserved", 0))
    limit = int(body["limit"])
    # The server's remaining value is already after reservations.  Older
    # servers did not expose it, so calculate the conservative equivalent.
    remaining = int(body.get("remaining", max(0, limit - used - reserved)))
    return LaneQuota(
        used=used,
        reserved=reserved,
        limit=limit,
        remaining=remaining,
        business_date=body.get("businessDate", ""),
        resets_at=body.get("resetsAt"),
    )
