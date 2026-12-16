from petc.analyzer.base import FuelType
from petc.api.server import _diesel_k_limit, _evaluated_pass_fail, _gas_limits, _gas_verdict_needs_vehicle_context, _psgc_entries, _require_desktop_capability
from petc.cec.pdf import _manila_time, _vehicle_type_label
from datetime import datetime, timezone


def test_motorcycle_gas_limits_follow_posted_model_year_bands() -> None:
    assert _gas_limits("MOTORCYCLE", 2007) == (4.5, 6000.0)
    assert _gas_limits("MOTORCYCLE", 2008) == (3.5, 4500.0)
    assert _gas_limits("MOTORCYCLE", 2017) == (2.5, 1000.0)


def test_tricycle_uses_motorcycle_gas_limits() -> None:
    readings = {"co_pct": 0.99, "hc_ppm": 458}

    assert _gas_limits("TRICYCLE", 2010) == (3.5, 4500.0)
    assert _evaluated_pass_fail(FuelType.GAS, readings, None, "TRICYCLE", 2010) is True


def test_cartesykj_motorcycle_frame_is_not_evaluated_as_four_wheel_gas() -> None:
    readings = {"co_pct": 1.0, "hc_ppm": 737}

    assert _evaluated_pass_fail(FuelType.GAS, readings, None, "MOTORCYCLE", 2008) is True
    assert _evaluated_pass_fail(FuelType.GAS, readings, None, "CAR", 2008) is False


def test_2016_motorcycle_with_hc_660_passes_the_gas_motor_threshold() -> None:
    readings = {"co_pct": 1.0, "hc_ppm": 660}

    assert _evaluated_pass_fail(FuelType.GAS, readings, None, None, None) is False
    assert _evaluated_pass_fail(FuelType.GAS, readings, None, "MOTORCYCLE", 2016) is True


def test_manual_gas_capture_defers_verdict_without_vehicle_context() -> None:
    assert _gas_verdict_needs_vehicle_context(FuelType.GAS, None, None, None) is True
    assert _gas_verdict_needs_vehicle_context(FuelType.GAS, None, "MOTORCYCLE", 2022) is False
    assert _gas_verdict_needs_vehicle_context(FuelType.GAS, True, None, None) is False
    assert _gas_verdict_needs_vehicle_context(FuelType.DIESEL, None, None, None) is False


def test_four_wheel_gas_limits_follow_posted_model_year_bands() -> None:
    assert _gas_limits("CAR", 2007) == (3.5, 600.0)
    assert _gas_limits("CAR", 2008) == (0.5, 250.0)
    assert _gas_limits("CAR", 2017) == (0.25, 100.0)


def test_diesel_k_limits_follow_posted_model_year_bands() -> None:
    assert _diesel_k_limit(2007) == 2.5
    assert _diesel_k_limit(2008) == 2.0
    assert _diesel_k_limit(2017) == 1.0

    readings = {"opacity_pct": 10, "k_value": 2.1}
    assert _evaluated_pass_fail(FuelType.DIESEL, readings, None, "CAR", 2007) is True
    assert _evaluated_pass_fail(FuelType.DIESEL, readings, None, "CAR", 2008) is False


def test_psgc_entries_rejects_non_directory_responses_and_sorts_options() -> None:
    assert _psgc_entries([
        {"code": "031400000", "name": "Bulacan"},
        {"code": "012800000", "name": "Ilocos Norte"},
    ]) == [
        {"code": "031400000", "name": "Bulacan"},
        {"code": "012800000", "name": "Ilocos Norte"},
    ]

    try:
        _psgc_entries({"error": "not a directory"})
    except ValueError as exc:
        assert "invalid response" in str(exc)
    else:
        raise AssertionError("A non-list PSGC response must not populate address selects")


def test_hardware_recovery_accepts_the_desktop_capability_without_manager_role(monkeypatch) -> None:
    monkeypatch.setenv("PETC_COMMISSIONING_TOKEN", "test-desktop-capability")

    assert _require_desktop_capability("test-desktop-capability") is None


def test_cec_uses_manila_time_and_motorcycle_configuration() -> None:
    issued_at = _manila_time(datetime(2026, 12, 14, 10, 9, 40, tzinfo=timezone.utc))

    assert issued_at.strftime("%I:%M:%S %p") == "06:09:40 PM"
    assert _vehicle_type_label({"vehicleType": "MOTORCYCLE", "motorcycleConfiguration": "W/O SIDECAR"}) == "MOTORCYCLE W/O SIDECAR"
