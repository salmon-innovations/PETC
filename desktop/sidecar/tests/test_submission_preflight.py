from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from petc.api.server import _validate_submission_payload


def valid_submission_payload() -> dict:
    return {
        "centerId": "center-1",
        "centerName": "Center",
        "testId": "test-1",
        "inspection": {"purpose": "FOR_RENEWAL"},
        "vehicle": {
            "plateNo": "MC1234",
            "mvNo": "MV-1",
            "fuelType": "GAS",
            "vehicleType": "MOTORCYCLE",
            "dotrVehicleGroup": "MOTORCYCLE",
            "motorcycleConfiguration": "W/O SIDECAR",
        },
        "owner": {
            "ownerType": "INDIVIDUAL",
            "firstName": "Ana",
            "lastName": "Santos",
            "address": "53 JUSTINO CRUZ ST., POBLACION II, MARILAO, BULACAN, 3019",
            "province": "BULACAN",
            "city": "MARILAO",
            "barangay": "POBLACION II",
            "zipCode": "3019",
        },
        "technician": {"technicianId": "technician-1", "technicianName": "Technician"},
    }


def gas_readings() -> dict:
    return {"co_pct": 0.1, "hc_ppm": 10, "co2_pct": 12, "o2_pct": 0.5, "lambda_value": 1.0, "rpm": 0}


def current_test() -> SimpleNamespace:
    return SimpleNamespace(inspection_purpose="FOR_RENEWAL", analyzer_serial="MQ-550")


def test_submission_preflight_accepts_complete_motorcycle_owner_data() -> None:
    _validate_submission_payload(valid_submission_payload(), current_test(), gas_readings(), photo_count=1)


@pytest.mark.parametrize(
    ("path", "value", "message"),
    [
        (("vehicle", "motorcycleConfiguration"), "", "vehicle.motorcycleConfiguration"),
        (("owner", "province"), "", "owner.province"),
        (("owner", "zipCode"), "123", "owner.zipCode"),
    ],
)
def test_submission_preflight_rejects_incomplete_motorcycle_or_owner_data(path, value, message) -> None:
    payload = valid_submission_payload()
    payload[path[0]][path[1]] = value

    with pytest.raises(HTTPException, match=message):
        _validate_submission_payload(payload, current_test(), gas_readings(), photo_count=1)


def test_submission_preflight_accepts_owner_without_zip_code() -> None:
    payload = valid_submission_payload()
    payload["owner"]["zipCode"] = ""

    _validate_submission_payload(payload, current_test(), gas_readings(), photo_count=1)


def test_submission_preflight_accepts_owner_without_barangay_when_orcr_does_not_list_one() -> None:
    payload = valid_submission_payload()
    payload["owner"]["barangay"] = ""

    _validate_submission_payload(payload, current_test(), gas_readings(), photo_count=1)
