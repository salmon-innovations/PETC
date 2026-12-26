from types import SimpleNamespace


def test_production_starts_diagnostics_when_analyzer_is_unavailable(monkeypatch, tmp_path):
    """A missing COM port must be recoverable through the Settings UI."""
    from petc import service
    from petc.config import PetcConfig
    from petc.analyzer.base import AnalyzerConnectionError
    from petc.api import server
    from petc.camera import builder as camera_builder
    from petc.cloud_sync import pusher
    from petc.db import session
    from petc.printer import builder as printer_builder
    from petc.submissions import reconciler

    class UnavailableAnalyzer:
        is_connected = False

        def connect(self):
            raise AnalyzerConnectionError("could not open port 'COM4'")

        def disconnect(self):
            pass

    class Camera:
        def open(self):
            pass

        def close(self):
            pass

    class Printer:
        pass

    class BackgroundWorker:
        def start(self):
            pass

        def stop(self):
            pass

    config = PetcConfig(
        profile="production", cloud_url="https://cloud.test", cloud_key="issued-key",
        expected_center="CENTER-1", expected_lane=1, path=tmp_path / "petc.properties",
        analyzer="serial_gas", analyzer_port="COM4", camera="opencv", printer="windows",
        gov_mock=False,
    )
    monkeypatch.setattr("petc.config.load_config", lambda: config)
    monkeypatch.setattr("petc.runtime.validate_desktop_startup_config", lambda *_, **__: SimpleNamespace(profile="production", enforce_hardware=True))
    monkeypatch.setattr(session, "init_db", lambda: None)
    monkeypatch.setattr(service, "_build_analyzer", UnavailableAnalyzer)
    monkeypatch.setattr(camera_builder, "build_camera_from_settings", Camera)
    monkeypatch.setattr(printer_builder, "build_printer_from_settings", Printer)
    monkeypatch.setattr(pusher, "CloudSyncPusher", lambda **_: BackgroundWorker())
    monkeypatch.setattr(reconciler, "SubmissionReconciler", BackgroundWorker)
    monkeypatch.setattr(server, "init", lambda *_: None)
    monkeypatch.setattr(server, "run", lambda **_: None)

    service.run()
