import pytest

from petc.runtime import ProductionConfigError, allow_mock_paths, validate_desktop_startup_config


def test_production_profile_rejects_mock_and_placeholder_settings(monkeypatch):
    monkeypatch.setenv("PETC_PROFILE", "production")
    with pytest.raises(ProductionConfigError) as exc:
        validate_desktop_startup_config(
            {
                "analyzer": "mock",
                "camera": "mock",
                "printer": "mock",
                "gov_mock": True,
                "cloud_url": "http://localhost:8080",
                "center_id": "dev-center",
                "cloud_key": "dev-insecure-key",
            }
        )
    message = str(exc.value)
    assert "Government simulation must be disabled" in message
    assert "PETC_ANALYZER" in message
    assert "PETC_CLOUD_KEY" in message


def test_production_profile_accepts_issued_settings(monkeypatch):
    monkeypatch.setenv("PETC_PROFILE", "production")
    runtime = validate_desktop_startup_config(
        {
            "analyzer": "serial_gas",
            "camera": "opencv",
            "printer": "system",
            "gov_mock": False,
            "cloud_url": "https://petc-api.example.gov",
            "center_id": "PETC-001",
            "cloud_key": "issued-center-key",
        }
    )
    assert runtime.profile == "production"


def test_production_profile_allows_windows_default_cec_printer(monkeypatch):
    monkeypatch.setenv("PETC_PROFILE", "production")
    runtime = validate_desktop_startup_config(
        {
            "analyzer": "serial_gas",
            "camera": "opencv",
            # The CEC print flow delegates to the Windows default printer,
            # rather than requiring a serial printer adapter.
            "printer": "mock",
            "gov_mock": False,
            "cloud_url": "https://petc-api.example.gov",
            "center_id": "PETC-001",
            "cloud_key": "issued-center-key",
        }
    )
    assert runtime.printer == "mock"


def test_properties_runtime_profile_disables_mock_fallback(monkeypatch):
    monkeypatch.setenv("PETC_PROFILE", "dev")
    monkeypatch.setenv("PETC_RUNTIME_PROFILE", "production")
    assert allow_mock_paths() is False
