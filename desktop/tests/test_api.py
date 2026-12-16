import json

import pytest
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from fastapi.testclient import TestClient

from petc.analyzer.mock import MockAnalyzer
from fastapi import HTTPException

from petc.api.server import (
    _canonical_submission_payload,
    _send_cec_pdf_to_default_printer,
    _zero_fill_diesel_readings,
    _validate_machine_readings,
    _validate_readings_for_do,
    app,
    init,
)
from petc.camera.capture import MockCameraCapture
from petc.db import models  # noqa: F401
from petc.db.session import Base, engine
from petc.gov.mock_client import MockGovRegistryClient
from petc.printer.mock import MockPrinter

MANILA = ZoneInfo("Asia/Manila")


class DummyCloudSync:
    def __init__(self):
        self.events = []

    def enqueue(self, entity_type, entity_id, payload):
        self.events.append((entity_type, entity_id, payload))


@pytest.fixture(autouse=True)
def wire_dependencies(tmp_path, monkeypatch):
    monkeypatch.setenv("PETC_PROFILE", "dev")
    # This suite exercises local analyzer/API behavior. Commissioning is
    # covered separately and the shipped app never sets this test-only flag.
    monkeypatch.setenv("PETC_TEST_ALLOW_UNCONFIGURED", "1")
    monkeypatch.setenv("PETC_DATA_DIR", str(tmp_path))
    monkeypatch.delenv("PETC_CLOUD_URL", raising=False)
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    analyzer = MockAnalyzer(result_delay_s=0)
    analyzer.connect()
    camera = MockCameraCapture()
    camera.open()
    printer = MockPrinter()
    init(analyzer, camera, printer, MockGovRegistryClient(), DummyCloudSync())


@pytest.fixture
def client():
    return TestClient(app)


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_cec_pdf_print_uses_windows_default_printer(monkeypatch, tmp_path):
    from petc.api import server

    pdf_path = tmp_path / "cec.pdf"
    pdf_path.write_bytes(b"%PDF-test")
    printed: list[tuple[str, str]] = []
    monkeypatch.setattr(server.os, "name", "nt")
    monkeypatch.setattr(server.os, "startfile", lambda path, operation: printed.append((path, operation)), raising=False)

    _send_cec_pdf_to_default_printer(pdf_path)

    assert printed == [(str(pdf_path), "print")]


def test_profile_update_requires_own_session(client):
    from petc.db.models import User
    from petc.db.session import SessionLocal

    with SessionLocal() as session:
        session.add_all([
            User(id="profile-a", email="a@test", password_hash="x", full_name="A", role="operator"),
            User(id="profile-b", email="b@test", password_hash="x", full_name="B", role="operator"),
        ])
        session.commit()

    payload = {"user_id": "profile-b", "email": "a@test", "full_name": "Updated A"}
    assert client.put("/auth/profile", json=payload).status_code == 401
    token = client.post("/auth/login", json={"email": "a@test", "password": "x"}).json()["token"]
    response = client.put("/auth/profile", json=payload, headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    assert response.json()["id"] == "profile-a"
    with SessionLocal() as session:
        assert session.get(User, "profile-b").full_name == "B"


def test_cloud_profile_update_does_not_require_a_local_sqlite_user(client, monkeypatch):
    from types import SimpleNamespace
    from petc.api import server
    from petc import cloud_client

    class CloudProfileClient:
        def update_desktop_profile(self, access_token, email, full_name):
            assert access_token == "cloud-access-token"
            assert email == "updated@example.com"
            assert full_name == "Updated Operator"
            return SimpleNamespace(
                access_token="refreshed-cloud-access-token",
                user={
                    "id": "cloud-user", "email": email, "fullName": full_name,
                    "role": "operator",
                },
            )

    monkeypatch.setattr(server, "_uses_cloud_desktop_auth", lambda: True)
    monkeypatch.setattr(cloud_client, "get_client", lambda: CloudProfileClient())
    server._local_session_users["cloud-session"] = "cloud-user"
    server._cloud_session_access_tokens["cloud-session"] = "cloud-access-token"

    response = client.put("/auth/profile", json={
        "email": "updated@example.com", "full_name": "Updated Operator",
    }, headers={"Authorization": "Bearer cloud-session"})

    assert response.status_code == 200
    assert response.json()["email"] == "updated@example.com"
    assert server._cloud_session_access_tokens["cloud-session"] == "refreshed-cloud-access-token"


def test_commissioning_rejects_calls_without_electron_capability(client):
    response = client.post("/commissioning/validate", json={
        "cloud_url": "http://cloud.test", "cloud_key": "issued-key",
        "expected_center": "CENTER-1", "expected_lane": "1",
    })
    assert response.status_code == 403


def test_reconfiguration_requires_manager_but_initial_commissioning_does_not(client, monkeypatch, tmp_path):
    from petc.config import write_config
    from petc.api import server
    monkeypatch.setenv("PETC_COMMISSIONING_TOKEN", "capability")
    monkeypatch.setenv("PETC_CONFIG_PATH", str(tmp_path / "missing.properties"))
    headers = {"X-PETC-Commissioning-Token": "capability"}
    body = {"cloud_url": "http://cloud.test", "cloud_key": "issued-key", "expected_center": "CENTER-1", "expected_lane": "1"}
    assert client.get("/commissioning/access").status_code == 403
    assert client.get("/commissioning/access", headers=headers).status_code == 204
    # It reaches live validation (503), rather than an authorization denial.
    assert client.post("/commissioning/validate", json=body, headers=headers).status_code == 503
    config_path = tmp_path / "configured.properties"
    write_config(cloud_url="http://cloud.test", cloud_key="issued-key", expected_center="CENTER-1", expected_lane=1, profile="dev", path=config_path)
    monkeypatch.setenv("PETC_CONFIG_PATH", str(config_path))
    from petc.submissions import reconciler
    monkeypatch.setattr(reconciler, "get_cached_lane_status", lambda: {"center_id": "CENTER-1", "lane_number": 1, "active": True, "identity_conflict": False})
    expired_headers = {**headers, "Authorization": "Bearer expired-token"}
    assert client.get("/commissioning/access", headers=expired_headers).status_code == 401
    assert client.post("/commissioning/validate", json=body, headers=expired_headers).status_code == 401
    server._local_sessions["operator-token"] = "operator"
    operator_headers = {**headers, "Authorization": "Bearer operator-token"}
    assert client.get("/commissioning/access", headers=operator_headers).status_code == 403
    denied = client.post("/commissioning/validate", json=body, headers=operator_headers)
    assert denied.status_code == 403
    server._local_sessions["manager-token"] = "manager"
    manager_headers = {**headers, "Authorization": "Bearer manager-token"}
    assert client.get("/commissioning/access", headers=manager_headers).status_code == 204
    allowed = client.post("/commissioning/validate", json=body, headers=manager_headers)
    assert allowed.status_code == 503


def test_restart_does_not_submit_previous_manila_day(client):
    from petc.db.models import EmissionTest, LtmsSubmission, User
    from petc.db.session import SessionLocal
    from petc.submissions.reconciler import SubmissionReconciler
    old = datetime.now(timezone.utc) - timedelta(days=1)
    with SessionLocal() as session:
        session.add(User(id="op1", email="op1@test", password_hash="x", full_name="Operator", role="operator"))
        session.flush()
        test = EmissionTest(id="old-test", operator_id="op1", plate_number="OLD123", fuel_type="GAS", session_token="old", tested_at=old)
        session.add(test)
        session.add(LtmsSubmission(id="old-sub", test_id="old-test", payload_json="{}", state="PENDING"))
        session.commit()

    class NoCloud:
        def presign_photo(self, *args):
            raise AssertionError("expired work must never call cloud")

    SubmissionReconciler()._dispatch_pending(NoCloud(), "old-sub")
    with SessionLocal() as session:
        assert session.get(LtmsSubmission, "old-sub").state == "EXPIRED"


def test_restart_expires_previous_day_foreign_lane_cloud_submission_without_poll(client, monkeypatch):
    from petc.db.models import EmissionTest, LtmsSubmission, User
    from petc.db.session import SessionLocal
    from petc.submissions import reconciler
    from petc.submissions.reconciler import SubmissionReconciler
    old = datetime.now(timezone.utc) - timedelta(days=1)
    with SessionLocal() as session:
        session.add(User(id="op-old", email="old@test", password_hash="x", full_name="Operator", role="operator")); session.flush()
        session.add(EmissionTest(id="foreign-test", operator_id="op-old", plate_number="OLD999", fuel_type="GAS", session_token="old", lane_id="old-lane", center_id="old-center", tested_at=old))
        session.add(LtmsSubmission(id="foreign-sub", test_id="foreign-test", state="WAITING_FOR_LTMS", cloud_submission_id="foreign-cloud"))
        session.commit()
    monkeypatch.setattr(reconciler, "get_cached_lane_status", lambda: {"lane_id": "new-lane", "center_id": "new-center"})
    class NoPoll:
        def get_submission(self, _id): raise AssertionError("expired foreign work must not be polled")
    SubmissionReconciler()._reconcile_once(NoPoll())
    with SessionLocal() as session:
        assert session.get(LtmsSubmission, "foreign-sub").state == "EXPIRED"


def test_conflict_cache_expires_prior_day_old_lane_without_poll(client, monkeypatch):
    """Exercise the real retained-old-cache credential-change path."""
    from petc.cloud_client import LaneProfile, LaneQuota
    from petc.db.models import EmissionTest, LtmsSubmission, User
    from petc.db.session import SessionLocal
    from petc.submissions import reconciler
    from petc.submissions.reconciler import SubmissionReconciler
    with SessionLocal() as session:
        session.add(User(id="op-conflict", email="conflict@test", password_hash="x", full_name="Operator", role="operator")); session.flush()
        session.add(EmissionTest(id="conflict-test", operator_id="op-conflict", plate_number="OLD111", fuel_type="GAS", session_token="old", lane_id="old-lane", center_id="old-center", tested_at=datetime.now(timezone.utc) - timedelta(days=1)))
        session.add(LtmsSubmission(id="conflict-sub", test_id="conflict-test", state="WAITING_FOR_LTMS", cloud_submission_id="old-cloud"))
        session.commit()
    monkeypatch.setattr(reconciler, "_lane_cache", {"lane_id": "old-lane", "center_id": "old-center", "active": True})
    reconciler._store_lane_status(
        LaneProfile(tenant_id="new-center", center_id="new-center", center_name="New", lane_id="new-lane", lane_number=1),
        LaneQuota(used=0, reserved=0, limit=80, remaining=80, business_date=datetime.now(MANILA).date().isoformat(), resets_at=None),
    )
    class NoPoll:
        def get_submission(self, _id): raise AssertionError("expired conflict work must not be polled")
    SubmissionReconciler()._reconcile_once(NoPoll())
    with SessionLocal() as session:
        assert session.get(LtmsSubmission, "conflict-sub").state == "EXPIRED"


def test_same_day_foreign_lane_cloud_submission_remains_for_manual_recovery(client, monkeypatch):
    from petc.db.models import EmissionTest, LtmsSubmission, User
    from petc.db.session import SessionLocal
    from petc.submissions import reconciler
    from petc.submissions.reconciler import SubmissionReconciler
    with SessionLocal() as session:
        session.add(User(id="op-today", email="today@test", password_hash="x", full_name="Operator", role="operator")); session.flush()
        session.add(EmissionTest(id="today-test", operator_id="op-today", plate_number="TODAY1", fuel_type="GAS", session_token="today", lane_id="old-lane", center_id="old-center", tested_at=datetime.now(timezone.utc)))
        session.add(LtmsSubmission(id="today-sub", test_id="today-test", state="WAITING_FOR_LTMS", cloud_submission_id="foreign-cloud"))
        session.commit()
    monkeypatch.setattr(reconciler, "get_cached_lane_status", lambda: {"lane_id": "new-lane", "center_id": "new-center"})
    assert SubmissionReconciler()._expire_previous_day_other_lane("today-sub") is False
    with SessionLocal() as session:
        assert session.get(LtmsSubmission, "today-sub").state == "WAITING_FOR_LTMS"


def test_status(client):
    r = client.get("/status")
    assert r.status_code == 200
    data = r.json()
    assert data["analyzer_connected"] is False
    assert data["printer_status"]["online"] is True


def test_machine_capture_accepts_zero_gas_values_without_rpm():
    _validate_machine_readings("GAS", {
        "co_pct": 0.0,
        "hc_ppm": 44.0,
        "co2_pct": 0.0,
        "o2_pct": 20.72,
        "lambda_value": 2.0,
        "rpm": None,
    })


def test_gas_submission_accepts_zero_or_missing_rpm():
    readings = {
        "co_pct": 0.0,
        "hc_ppm": 44.0,
        "co2_pct": 0.0,
        "o2_pct": 20.72,
        "lambda_value": 2.0,
        "rpm": None,
    }
    _validate_readings_for_do("GAS", readings)

    readings["rpm"] = 0
    _validate_readings_for_do("GAS", readings)

    readings["rpm"] = 900
    _validate_readings_for_do("GAS", readings)

    readings["rpm"] = -1
    with pytest.raises(HTTPException, match="reading rpm must be zero or greater"):
        _validate_readings_for_do("GAS", readings)


def test_missing_diesel_readings_record_zero_for_upload():
    _validate_machine_readings("DIESEL", {
        "k_value": 0.8, "opacity_pct": None, "rpm": None,
    }, allow_k_only=True)
    with pytest.raises(HTTPException, match="reading opacity_pct is required"):
        _validate_readings_for_do("DIESEL", {
            "k_value": 0.8, "opacity_pct": None, "rpm": None,
        })
    readings = _zero_fill_diesel_readings({
        "k_value": None, "opacity_pct": None, "rpm": None,
    })
    assert readings == {"k_value": 0.0, "opacity_pct": 0.0, "rpm": 0}
    _validate_readings_for_do("DIESEL", readings)


def test_mqy200_result_waits_for_explicit_acceptance(client, monkeypatch):
    from petc.api import server
    from petc.analyzer.base import AnalyzerResult, DieselReading, FuelType
    from petc.analyzer.cartesykj_desiel import CartesykjDieselAnalyzer
    from petc.db.models import EmissionTest, User
    from petc.db.session import SessionLocal

    analyzer = CartesykjDieselAnalyzer(port="FAKE", serial_no="MQ123")
    analyzer._token = "mqy-session"
    analyzer._progress = {
        "state": "complete", "message": "Six tests complete", "cycle": 6,
        "peaks": [0.8] * 6, "cycles": [], "average": None,
    }
    analyzer._result = AnalyzerResult(
        fuel_type=FuelType.DIESEL,
        reading=DieselReading(opacity_pct=0.8, k_value=0.8),
        raw_bytes=b"MQY200-SIX-CYCLES", serial_no="MQ123",
    )
    monkeypatch.setattr(server, "_analyzer", analyzer)
    with SessionLocal() as session:
        session.add(User(id="mq-op", email="mq@test", password_hash="x", full_name="Operator", role="operator"))
        session.flush()
        session.add(EmissionTest(
            id="mq-test", operator_id="mq-op", plate_number="DIESEL123",
            fuel_type="DIESEL", session_token="mqy-session",
            started_at=datetime.now(timezone.utc), tested_at=datetime.now(timezone.utc),
        ))
        session.commit()

    pending = client.get("/test/mqy-session/result")
    assert pending.status_code == 202
    assert pending.json()["capture_sequence"]["state"] == "complete"
    accepted = client.get("/test/mqy-session/result?accept_result=true")
    assert accepted.status_code == 200
    assert accepted.json()["readings"]["k_value"] == 0.8
    assert accepted.json()["readings"]["opacity_pct"] == 0.8
    assert accepted.json()["readings"]["rpm"] == 0
    assert accepted.json()["capture_sequence"]["average"] == 0.8


def test_start_and_get_result(client):
    start = client.post(
        "/test/start",
        json={
            "operator_id": "op1",
            "plate_number": "ABC123",
            "fuel_type": "GAS",
            "inspection_purpose": "FOR_COMPLIANCE",
        },
    )
    assert start.status_code == 200
    token = start.json()["session_token"]

    result = client.get(f"/test/{token}/result")
    assert result.status_code == 200
    assert result.json()["pass_fail"] is True
    assert result.json()["fuel_type"] == "GAS"
    assert result.json()["test_id"]
    detail = client.get(f"/tests/{result.json()['test_id']}")
    assert detail.json()["inspectionPurpose"] == "FOR_COMPLIANCE"


def test_live_result_peeks_without_consuming_session(client):
    start = client.post(
        "/test/start",
        json={
            "operator_id": "op1",
            "plate_number": "ABC123",
            "fuel_type": "GAS",
            "inspection_purpose": "FOR_COMPLIANCE",
        },
    )
    assert start.status_code == 200
    token = start.json()["session_token"]

    live = client.get(f"/test/{token}/live")
    assert live.status_code == 200
    assert live.json()["state"] == "ready"
    assert live.json()["readings"]["co_pct"] is not None

    result = client.get(f"/test/{token}/result")
    assert result.status_code == 200
    assert result.json()["readings"]["co_pct"] == 0.12

def test_start_rejects_unknown_inspection_purpose(client):
    start = client.post(
        "/test/start",
        json={
            "operator_id": "op1",
            "plate_number": "ABC123",
            "fuel_type": "GAS",
            "inspection_purpose": "OTHER",
        },
    )
    assert start.status_code == 422


def test_start_is_blocked_when_current_lane_has_no_remaining_capacity(client, monkeypatch):
    from petc.submissions import reconciler

    monkeypatch.setattr(reconciler, "get_cached_lane_status", lambda: {
        "tenant_id": "center-1", "lane_id": "lane-1", "lane_number": 1,
        "active": True, "used": 78, "reserved": 2, "limit": 80,
        "remaining": 0, "business_date": datetime.now(MANILA).date().isoformat(),
        "resets_at": "2026-08-04T00:00:00+08:00",
    })
    response = client.post("/test/start", json={
        "operator_id": "op1", "plate_number": "CAP123", "fuel_type": "GAS",
    })

    assert response.status_code == 429
    assert response.json()["detail"]["code"] == "LANE_DAILY_UPLOAD_LIMIT_REACHED"
    assert response.json()["detail"]["reserved"] == 2


def test_start_snapshots_authenticated_lane_on_local_test(client, monkeypatch):
    from petc.db.models import EmissionTest
    from petc.db.session import SessionLocal
    from petc.submissions import reconciler

    monkeypatch.setattr(reconciler, "get_cached_lane_status", lambda: {
        "tenant_id": "tenant-1", "center_id": "center-1", "lane_id": "lane-2", "lane_number": 2,
        "active": True, "used": 12, "reserved": 1, "limit": 80,
        "remaining": 67, "business_date": datetime.now(MANILA).date().isoformat(),
    })
    response = client.post("/test/start", json={
        "operator_id": "op1", "plate_number": "LANE123", "fuel_type": "GAS",
    })
    assert response.status_code == 200
    with SessionLocal() as session:
        test = session.get(EmissionTest, response.json()["test_id"])
        assert (test.center_id, test.lane_id, test.lane_number) == ("center-1", "lane-2", 2)


def test_submission_payload_identity_is_replaced_with_lane_profile():
    from petc.api.server import _apply_authoritative_lane_identity

    payload = _apply_authoritative_lane_identity({
        "centerId": "dev-center", "centerName": "PETC Center", "testId": "test-1",
    }, {
        "tenant_id": "tenant-1", "center_id": "center-1", "center_name": "Makati PETC",
        "lane_id": "lane-2", "lane_number": 2,
    })

    assert payload["centerId"] == "center-1"
    assert payload["centerName"] == "Makati PETC"
    assert payload["laneId"] == "lane-2"
    assert payload["laneNumber"] == 2


def test_production_requires_current_lane_quota_before_start(client, monkeypatch):
    from petc.submissions import reconciler

    monkeypatch.setenv("PETC_PROFILE", "production")
    monkeypatch.setattr(reconciler, "get_cached_lane_status", lambda: None)
    response = client.post("/test/start", json={
        "operator_id": "op1", "plate_number": "NOQUOTA", "fuel_type": "GAS",
    })
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "LANE_QUOTA_UNAVAILABLE"


def test_upload_rejects_test_from_a_prior_manila_date(client):
    from petc.db.models import EmissionTest
    from petc.db.session import SessionLocal

    start = client.post("/test/start", json={
        "operator_id": "op1", "plate_number": "LATE123", "fuel_type": "GAS",
    })
    token = start.json()["session_token"]
    test_id = client.get(f"/test/{token}/result").json()["test_id"]
    with SessionLocal() as session:
        test = session.get(EmissionTest, test_id)
        test.tested_at = datetime.now(timezone.utc) - timedelta(days=1)
        session.commit()

    response = client.post("/api/v1/upload/submit", json={"payload": {"testId": test_id}})
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "LATE_TEST_SUBMISSION_NOT_ALLOWED"


def test_test_datetime_is_explicit_utc_at_manila_midnight_boundary(client):
    from petc.db.models import EmissionTest
    from petc.db.session import SessionLocal

    start = client.post("/test/start", json={
        "operator_id": "op1", "plate_number": "TZ1234", "fuel_type": "GAS",
    })
    test_id = start.json()["test_id"]
    # 00:30 in Manila on 4 Aug, but still 3 Aug in UTC. A naive value would
    # otherwise be incorrectly interpreted as 16:30 Manila by the cloud.
    with SessionLocal() as session:
        test = session.get(EmissionTest, test_id)
        test.tested_at = datetime(2026, 8, 3, 16, 30)  # SQLite's naive UTC form
        session.commit()

    detail = client.get(f"/tests/{test_id}").json()
    assert detail["testedAt"] == "2026-08-03T16:30:00+00:00"


def test_vehicle_lookup_uses_mock_and_cache(client):
    first = client.post("/api/v1/vehicle/lookup", json={"plate": "DSL1234"})
    assert first.status_code == 200
    assert first.json()["found"] is True
    assert first.json()["source"] == "LTMS"
    assert first.json()["vehicle"]["fuelType"] == "DIESEL"
    assert first.json()["owner"]["ownerType"] == "ORGANIZATION"

    second = client.post("/api/v1/vehicle/lookup", json={"plate": "DSL1234"})
    assert second.status_code == 200
    assert second.json()["source"] == "LTMS_CACHE"


@pytest.mark.parametrize("fuel_type, plate_number", [
    ("GAS", "ABC1234"),
    ("DIESEL", "DSL1234"),
])
def test_upload_submit_accepts_full_wizard_payload(client, fuel_type, plate_number):
    start = client.post(
        "/test/start",
        json={"operator_id": "op1", "plate_number": plate_number, "fuel_type": fuel_type},
    )
    token = start.json()["session_token"]
    result = client.get(f"/test/{token}/result").json()
    test_id = result["test_id"]
    client.post("/camera/capture", json={"test_id": test_id, "photo_type": "FRONT"})
    client.post("/camera/capture", json={"test_id": test_id, "photo_type": "REAR"})
    detail = client.get(f"/tests/{test_id}").json()

    lookup = client.post("/api/v1/vehicle/lookup", json={"plate": plate_number}).json()
    payload = {
        "centerName": "PETC Center",
        "testId": test_id,
        "testDatetime": detail["testedAt"],
        "inspection": {"purpose": detail["inspectionPurpose"]},
        "vehicle": {
            "plateNo": lookup["vehicle"]["plateNo"],
            "mvNo": lookup["vehicle"]["mvNo"],
            "fuelType": lookup["vehicle"]["fuelType"],
            "make": lookup["vehicle"]["make"],
            "series": lookup["vehicle"]["series"],
            "yearModel": lookup["vehicle"]["yearModel"],
        },
        "owner": {
            **lookup["owner"],
            "province": "BULACAN",
            "barangay": "POBLACION II",
            "zipCode": "3019",
        },
        "engineFlags": {"turbo": "NON_TURBO", "aspiration": "N_ASPIRATED", "condition": "CONVENTIONAL"},
        "readings": detail["readings"],
        # The renderer's verdict is deliberately wrong; the upload must use
        # the captured test verdict instead of trusting browser state.
        "verdict": {"pass": False, "label": "FAIL", "reasons": ["forged"]},
        "technician": {
                "technicianId": "technician-1",
            "technicianName": "Mock PETC Operator",
            "tesdaCertNo": "TESDA-MOCK-001",
            "certificationNo": "PETC-CERT-MOCK",
        },
        "photos": detail["photos"],
    }
    if fuel_type == "DIESEL":
        payload["readings"] = {"opacity_pct": None, "k_value": None, "rpm": None}

    wrong_purpose = {
        **payload,
        "inspection": {"purpose": "FOR_COMPLIANCE"},
    }
    rejected = client.post("/api/v1/upload/submit", json={"payload": wrong_purpose})
    assert rejected.status_code == 409

    submitted = client.post("/api/v1/upload/submit", json={"payload": payload})
    assert submitted.status_code == 200
    assert submitted.json()["state"] == "ACCEPTED"
    assert submitted.json()["certificateNo"].startswith("CERT-")
    if fuel_type == "DIESEL":
        from petc.db.models import LtmsSubmission
        from petc.db.session import SessionLocal

        with SessionLocal() as session:
            submission = session.query(LtmsSubmission).filter_by(test_id=test_id).one()
            assert json.loads(submission.payload_json)["readings"] == {
                "opacity_pct": 0.0, "k_value": 0.0, "rpm": 0,
            }


def test_reconciling_submission_can_save_a_local_correction_without_replay(client, monkeypatch):
    start = client.post(
        "/test/start",
        json={"operator_id": "op1", "plate_number": "RECON123", "fuel_type": "GAS"},
    )
    token = start.json()["session_token"]
    test_id = client.get(f"/test/{token}/result").json()["test_id"]
    client.post("/camera/capture", json={"test_id": test_id, "photo_type": "FRONT"})
    detail = client.get(f"/tests/{test_id}").json()

    payload = {
        "centerName": "PETC Center",
        "testId": test_id,
        "testDatetime": detail["testedAt"],
        "inspection": {"purpose": detail["inspectionPurpose"]},
        "vehicle": {
            "plateNo": "RECON123", "mvNo": "MV-RECON", "engineNo": "ENGINE-RECON",
            "chassisNo": "CHASSIS-RECON", "make": "HONDA", "series": "CITY",
            "yearModel": 2022, "vehicleType": "CAR", "bodyType": "SEDAN", "fuelType": "GAS",
        },
        "owner": {
            "ownerType": "INDIVIDUAL", "firstName": "ANA", "lastName": "SANTOS",
            "address": "1 TEST ST, MARILAO, BULACAN, 3019", "province": "BULACAN",
            "city": "MARILAO", "barangay": "POBLACION", "zipCode": "3019",
        },
        "technician": {"technicianId": "technician-1", "technicianName": "Mock PETC Operator"},
        "readings": {"co_pct": 999},
        "verdict": {"pass": False, "label": "FAIL", "reasons": ["forged"]},
    }
    from petc.db.models import LtmsSubmission
    from petc.db.session import SessionLocal
    from petc.submissions import workstation

    monkeypatch.setattr(workstation, "physical_system_drive_serial", lambda: "PETC-SYSTEM-DISK-RECON")

    with SessionLocal() as session:
        session.add(LtmsSubmission(
            id="reconciling-submission", test_id=test_id, state="RECONCILING",
            payload_json=json.dumps({"vehicle": {"bodyType": "OLD"}}),
        ))
        session.commit()

    open_queue = client.get("/tests?ltms_state=OPEN")
    assert open_queue.status_code == 200
    assert any(row["id"] == test_id and row["ltmsState"] == "RECONCILING" for row in open_queue.json())

    response = client.put("/api/v1/upload/reconcile/reconciling-submission", json={"payload": payload})

    assert response.status_code == 200
    assert response.json()["state"] == "RECONCILING"
    assert "no LTMS replay" in response.json()["statusMessage"]
    with SessionLocal() as session:
        saved = session.get(LtmsSubmission, "reconciling-submission")
        saved_payload = json.loads(saved.payload_json)
        assert saved_payload["vehicle"]["bodyType"] == "SEDAN"
        assert saved_payload["readings"] == detail["readings"]
        assert saved_payload["hddserial"] == "PETC-SYSTEM-DISK-RECON"

    from petc import cloud_client as cc
    from petc.api import server

    monkeypatch.setattr(cc, "is_available", lambda: True)
    monkeypatch.setattr(cc, "get_client", lambda: object())
    monkeypatch.setattr(server, "_dispatch_and_wait_for_cloud", lambda submission_id, cloud: {
        "state": "WAITING_FOR_LTMS", "submissionId": submission_id, "queued": True,
    })
    replay = client.put("/api/v1/upload/reconcile/reconciling-submission", json={
        "payload": payload,
        "reupload": True,
        "reason": "LTMS IT authorized corrected OR and CEC re-upload",
    })
    assert replay.status_code == 200
    assert replay.json()["state"] == "WAITING_FOR_LTMS"
    with SessionLocal() as session:
        replayed = session.get(LtmsSubmission, "reconciling-submission")
        assert replayed.state == "PENDING"
        replayed_payload = json.loads(replayed.payload_json)
        assert replayed_payload["reconciliation"]["authorized"] is True
        assert replayed_payload["hddserial"] == "PETC-SYSTEM-DISK-RECON"

    with SessionLocal() as session:
        session.add(LtmsSubmission(
            id="action-required-submission", test_id=test_id, state="ACTION_REQUIRED",
            payload_json=json.dumps({"vehicle": {"bodyType": "OLD"}}),
        ))
        session.commit()
    retry = client.put("/api/v1/upload/reconcile/action-required-submission", json={
        "payload": payload,
        "retry_action_required": True,
        "reason": "Confirmed the LTMS registration details",
    })
    assert retry.status_code == 200
    with SessionLocal() as session:
        retried = session.get(LtmsSubmission, "action-required-submission")
        assert retried.state == "PENDING"
        assert "reconciliation" not in json.loads(retried.payload_json)


@pytest.mark.parametrize("profile", ["dev", "production"])
def test_cloud_upload_waits_for_acceptance_and_makes_cec_available(client, monkeypatch, tmp_path, profile):
    """The normal cloud path must preserve the preview-first operator flow."""
    from petc import cloud_client as cc
    from petc.api import server
    from petc.cloud_client import PresignResult, SubmissionCreated, SubmissionStatus
    from petc.config import write_config
    from petc.submissions import reconciler, workstation
    from petc.submissions.evidence import irds_evidence_path

    center_id = "CENTER-1" if profile == "production" else "dev-center"
    monkeypatch.delenv("PETC_CENTER_ID", raising=False)
    lane = None
    if profile == "production":
        lane = {
            "center_id": center_id, "center_name": "PETC Center", "lane_id": "lane-1",
            "lane_number": 1, "active": True, "remaining": 1,
        }
    monkeypatch.setattr(reconciler, "get_cached_lane_status", lambda: lane)

    start = client.post(
        "/test/start",
        json={"operator_id": "op1", "plate_number": "SYNC123", "fuel_type": "GAS"},
    )
    token = start.json()["session_token"]
    result = client.get(f"/test/{token}/result").json()
    test_id = result["test_id"]
    composite = b"\xff\xd8four-view-composite\xff\xd9"
    capture = client.post(f"/api/v1/tests/{test_id}/photo", files={
        "file": ("visible.jpg", b"\xff\xd8visible\xff\xd9", "image/jpeg"),
        "irds_evidence": ("composite.jpg", composite, "image/jpeg"),
    })
    assert capture.status_code == 200
    assert irds_evidence_path(test_id).read_bytes() == composite
    detail = client.get(f"/tests/{test_id}").json()
    assert len(detail["photos"]) == 1
    assert len(client.get(f"/tests/{test_id}/photos").json()) == 1
    lookup = client.post("/api/v1/vehicle/lookup", json={"plate": "SYNC123"}).json()
    payload = {
        "centerName": "PETC Center",
        "testId": test_id,
        "hddserial": "FORGED-BY-RENDERER",
        "testDatetime": detail["testedAt"],
        "inspection": {"purpose": "FOR_RENEWAL"},
        "vehicle": {
            "plateNo": lookup["vehicle"]["plateNo"],
            "mvNo": lookup["vehicle"]["mvNo"],
            "fuelType": lookup["vehicle"]["fuelType"],
            "make": lookup["vehicle"]["make"],
            "series": lookup["vehicle"]["series"],
            "yearModel": lookup["vehicle"]["yearModel"],
        },
        "owner": {
            **lookup["owner"],
            "province": "BULACAN",
            "barangay": "POBLACION II",
            "zipCode": "3019",
        },
        "engineFlags": {"turbo": "NON_TURBO", "aspiration": "N_ASPIRATED", "condition": "CONVENTIONAL"},
        "readings": detail["readings"],
        "verdict": {"pass": True, "label": "PASS", "reasons": []},
        "technician": {
                "technicianId": "technician-1",
            "technicianName": "Mock PETC Operator",
            "tesdaCertNo": "TESDA-MOCK-001",
            "certificationNo": "PETC-CERT-MOCK",
        },
        "photos": detail["photos"],
    }

    class AcceptingCloud:
        def __init__(self):
            self.polls = 0
            self.photo_types = []

        def presign_photo(self, _test_id, photo_id, _photo_type, _mime_type, _sha256):
            self.photo_types.append(_photo_type)
            return PresignResult(s3_key=f"mock/{photo_id}.jpg", upload_url="https://upload.invalid")

        def upload_photo(self, _upload_url, _data, _mime_type):
            return None

        def create_submission(self, _center_id, _test_id, _payload):
            assert _payload["centerId"] == center_id
            assert len(_payload["photos"]) == 1
            assert _payload["hddserial"] == "PETC-SYSTEM-DISK-001"
            assert _payload["verdict"]["pass"] is True
            assert _payload["verdict"]["label"] == "PASS"
            assert _payload["irdsEvidence"]["s3Key"].startswith("mock/")
            assert len(_payload["irdsEvidence"]["sha256"]) == 64
            return SubmissionCreated(submission_id="cloud-submission-1", state="PENDING")

        def get_submission(self, _submission_id):
            self.polls += 1
            if self.polls == 1:
                return SubmissionStatus("IN_FLIGHT", None, None, None)
            return SubmissionStatus(
                "ACCEPTED", "CERT-SYNC123", None, None,
                or_no="20260000000000001", dermalog_token="A" * 32,
                valid_from="2026-08-04", valid_until="2026-10-03",
            )

    cloud = AcceptingCloud()
    monkeypatch.setattr(cc, "is_available", lambda: True)
    monkeypatch.setattr(cc, "get_client", lambda: cloud)
    monkeypatch.setattr(workstation, "physical_system_drive_serial", lambda: "PETC-SYSTEM-DISK-001")
    monkeypatch.setattr(server, "_FOREGROUND_SUBMISSION_POLL_S", 0)

    if profile == "production":
        config_path = tmp_path / "petc.properties"
        write_config(
            cloud_url="https://cloud.test", cloud_key="issued-key", expected_center=center_id,
            expected_lane=1, profile=profile, path=config_path,
        )
        monkeypatch.setenv("PETC_CONFIG_PATH", str(config_path))
        monkeypatch.setenv("PETC_RUNTIME_PROFILE", profile)
        wrong_center = {**payload, "centerId": "OTHER-CENTER"}
        denied = client.post("/api/v1/upload/submit", json={"payload": wrong_center})
        assert denied.status_code == 403
        assert cloud.photo_types == []

    submitted = client.post("/api/v1/upload/submit", json={"payload": payload})

    assert submitted.status_code == 200
    assert submitted.json()["state"] == "ACCEPTED"
    assert submitted.json()["certificateNo"] == "CERT-SYNC123"
    assert submitted.json()["queued"] is False
    assert cloud.polls == 2
    assert cloud.photo_types == ["FRONT", "IRDS_EVIDENCE"]
    pdf = client.get(f"/api/v1/cec/{submitted.json()['submissionId']}/pdf")
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"


def test_verification_retake_exposes_only_latest_visible_photo(client):
    from petc.submissions.evidence import irds_evidence_path

    start = client.post("/test/start", json={
        "operator_id": "op1", "plate_number": "PHOTO12", "fuel_type": "GAS",
    })
    test_id = start.json()["test_id"]
    first = client.post(f"/api/v1/tests/{test_id}/photo", files={
        "file": ("visible.jpg", b"\xff\xd8first\xff\xd9", "image/jpeg"),
        "irds_evidence": ("composite.jpg", b"\xff\xd8first-composite\xff\xd9", "image/jpeg"),
    })
    second = client.post(f"/api/v1/tests/{test_id}/photo", files={
        "file": ("visible.jpg", b"\xff\xd8second\xff\xd9", "image/jpeg"),
        "irds_evidence": ("composite.jpg", b"\xff\xd8second-composite\xff\xd9", "image/jpeg"),
    })
    assert first.status_code == second.status_code == 200
    assert irds_evidence_path(test_id).read_bytes() == b"\xff\xd8second-composite\xff\xd9"
    photos = client.get(f"/tests/{test_id}/photos").json()
    assert len(photos) == 1
    assert photos[0]["id"] == second.json()["id"]
    assert client.get(f"/api/v1/photos/{first.json()['id']}").status_code == 404
    assert client.get("/api/v1/photos/irds-evidence").status_code == 404


def test_verification_rejects_non_jpeg_evidence(client):
    start = client.post("/test/start", json={
        "operator_id": "op1", "plate_number": "PHOTO34", "fuel_type": "GAS",
    })
    test_id = start.json()["test_id"]
    response = client.post(f"/api/v1/tests/{test_id}/photo", files={
        "file": ("visible.jpg", b"\xff\xd8visible\xff\xd9", "image/jpeg"),
        "irds_evidence": ("composite.png", b"not-a-jpeg", "image/png"),
    })
    assert response.status_code == 422
    assert client.get(f"/tests/{test_id}/photos").json() == []


def test_cloud_upload_timeout_returns_waiting_without_losing_durable_row(client, monkeypatch):
    from petc.api import server
    from petc.cloud_client import SubmissionCreated, SubmissionStatus
    from petc.db.models import EmissionTest, LtmsSubmission, User
    from petc.db.session import SessionLocal

    with SessionLocal() as session:
        session.add(User(id="op-wait", email="wait@test", password_hash="x", full_name="Operator", role="operator"))
        session.flush()
        session.add(EmissionTest(
            id="wait-test", operator_id="op-wait", plate_number="WAIT123",
            fuel_type="GAS", session_token="wait", tested_at=datetime.now(timezone.utc),
        ))
        session.add(LtmsSubmission(
            id="wait-sub", test_id="wait-test", payload_json="{}",
            state="PENDING", submitted_at=datetime.now(timezone.utc),
        ))
        session.commit()

    class PendingCloud:
        def create_submission(self, _center_id, _test_id, _payload):
            return SubmissionCreated(submission_id="cloud-wait", state="PENDING")

        def get_submission(self, _submission_id):
            return SubmissionStatus("PENDING", None, None, None)

    monkeypatch.setattr(server, "_FOREGROUND_SUBMISSION_TIMEOUT_S", 0)
    response = server._dispatch_and_wait_for_cloud("wait-sub", PendingCloud())

    assert response["state"] == "WAITING_FOR_LTMS"
    assert response["queued"] is True
    with SessionLocal() as session:
        row = session.get(LtmsSubmission, "wait-sub")
        assert row.state == "WAITING_FOR_LTMS"
        assert row.cloud_submission_id == "cloud-wait"


def test_abort(client):
    start = client.post(
        "/test/start",
        json={"operator_id": "op1", "plate_number": "XYZ999", "fuel_type": "GAS"},
    )
    token = start.json()["session_token"]
    abort = client.post(f"/test/{token}/abort")
    assert abort.status_code == 200

    result = client.get(f"/test/{token}/result")
    assert result.status_code == 408


def test_print_receipt(client):
    r = client.post(
        "/print/receipt",
        json={
            "test_id": "t-001",
            "plate_number": "ABC123",
            "vehicle_make": "Toyota",
            "vehicle_model": "Vios",
            "year": 2019,
            "fuel_type": "GAS",
            "pass_fail": True,
            "operator_name": "Juan dela Cruz",
            "center_name": "Makati ETC",
            "copies": 2,
        },
    )
    assert r.status_code == 200
    assert r.json()["printed"] is True


def test_mqy200_waits_for_explicit_result_acceptance(client, monkeypatch):
    from petc.analyzer.cartesykj_desiel import CartesykjDieselAnalyzer
    from petc.analyzer.base import AnalyzerResult, DieselReading, FuelType
    from .test_cartesykj_desiel import FakeSerial, frame

    analyzer = CartesykjDieselAnalyzer(port="FAKE")
    analyzer._serial = FakeSerial([frame(1)])
    monkeypatch.setattr("petc.analyzer.serial_base.list_serial_ports", lambda: [{"device": "FAKE"}])
    monkeypatch.setattr(analyzer, "_run", lambda: None)
    camera = MockCameraCapture()
    camera.open()
    sync = DummyCloudSync()
    init(analyzer, camera, MockPrinter(), MockGovRegistryClient(), sync)
    start = client.post("/test/start", json={
        "operator_id": "op1", "plate_number": "DSL1234", "fuel_type": "DIESEL",
    })
    assert start.status_code == 200
    token = start.json()["session_token"]
    running = client.get(f"/test/{token}/result")
    assert running.status_code == 202
    assert running.json()["capture_sequence"]["average"] is None
    analyzer._progress.update(state="complete", peaks=[1, 2, 3, 4, 5, 6])
    analyzer._result = AnalyzerResult(
        fuel_type=FuelType.DIESEL, reading=DieselReading(opacity_pct=3.5, k_value=3.5),
        raw_bytes=b"".join(frame(k) for k in range(1, 7)),
    )
    ready = client.get(f"/test/{token}/result")
    assert ready.status_code == 202
    assert ready.json()["capture_sequence"]["peaks"] == [1, 2, 3, 4, 5, 6]
    assert ready.json()["capture_sequence"]["average"] is None
    assert not any(e[0] == "emission_test_result" for e in sync.events)
    accepted = client.get(f"/test/{token}/result?accept_result=true")
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["readings"]["k_value"] == 3.5
    assert accepted.json()["readings"]["opacity_pct"] == 3.5
    assert accepted.json()["readings"]["rpm"] == 0
    assert accepted.json()["capture_sequence"]["average"] == 3.5
    assert any(e[0] == "emission_test_result" for e in sync.events)


def test_analyzer_settings_unchanged_connected_reuses_existing_analyzer(client, monkeypatch):
    from petc.api import server
    from petc.db.models import AppSetting
    from petc.db.session import SessionLocal

    class ConnectedAnalyzer:
        is_connected = True

        def disconnect(self):
            raise AssertionError("unchanged settings should not disconnect")

    with SessionLocal() as session:
        session.add_all([
            AppSetting(key="analyzer.type", value="cartesykj_diesel"),
            AppSetting(key="analyzer.port", value="COM9"),
            AppSetting(key="analyzer.baud", value="9600"),
            AppSetting(key="analyzer.data_bits", value="8"),
            AppSetting(key="analyzer.parity", value="N"),
            AppSetting(key="analyzer.stop_bits", value="1"),
            AppSetting(key="analyzer.address", value="01"),
            AppSetting(key="analyzer.serial_no", value="MQY-001"),
        ])
        session.commit()

    monkeypatch.setattr(server, "_analyzer", ConnectedAnalyzer())
    monkeypatch.setattr(
        "petc.analyzer.builder.build_analyzer_from_settings",
        lambda: pytest.fail("unchanged connected settings should not build another analyzer"),
    )

    response = client.put("/api/v1/settings/analyzer", json={
        "type": "cartesykj_diesel",
        "port": "COM9",
        "baud": 9600,
        "dataBits": 8,
        "parity": "N",
        "stopBits": 1,
        "address": "01",
        "serialNo": "MQY-001",
    })

    assert response.status_code == 200
    assert response.json() == {"applied": True, "connected": True}


def test_analyzer_settings_same_port_releases_old_handle_before_new_connect(client, monkeypatch):
    from petc.api import server
    from petc.db.models import AppSetting
    from petc.db.session import SessionLocal

    events = []

    class FakeAnalyzer:
        def __init__(self, name):
            self.name = name
            self.connected = True

        @property
        def is_connected(self):
            return self.connected

        def connect(self):
            events.append(f"{self.name}:connect")
            self.connected = True

        def disconnect(self):
            events.append(f"{self.name}:disconnect")
            self.connected = False

    old = FakeAnalyzer("old")
    new = FakeAnalyzer("new")
    new.connected = False

    with SessionLocal() as session:
        session.add_all([
            AppSetting(key="analyzer.type", value="cartesykj_diesel"),
            AppSetting(key="analyzer.port", value="COM9"),
            AppSetting(key="analyzer.baud", value="9600"),
            AppSetting(key="analyzer.data_bits", value="8"),
            AppSetting(key="analyzer.parity", value="N"),
            AppSetting(key="analyzer.stop_bits", value="1"),
            AppSetting(key="analyzer.address", value="01"),
            AppSetting(key="analyzer.serial_no", value="OLD"),
        ])
        session.commit()

    monkeypatch.setattr(server, "_analyzer", old)
    monkeypatch.setattr("petc.analyzer.builder.build_analyzer_from_settings", lambda: new)

    response = client.put("/api/v1/settings/analyzer", json={
        "type": "cartesykj_diesel",
        "port": "COM9",
        "baud": 9600,
        "dataBits": 8,
        "parity": "N",
        "stopBits": 1,
        "address": "01",
        "serialNo": "NEW",
    })

    assert response.status_code == 200
    assert response.json() == {"applied": True, "connected": True}
    assert events[:2] == ["old:disconnect", "new:connect"]
    assert server._analyzer is new
