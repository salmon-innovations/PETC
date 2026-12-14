"""IRDS hardware identity must come from the PETC Windows PC, not the cloud."""

from subprocess import CompletedProcess

from petc.submissions import workstation


def test_mq550_readings_receive_one_persisted_gas_verdict():
    from petc.analyzer.base import FuelType
    from petc.api.server import _evaluated_pass_fail

    assert _evaluated_pass_fail(FuelType.GAS, {"co_pct": 0.77, "hc_ppm": 293}, None) is True
    assert _evaluated_pass_fail(FuelType.GAS, {"co_pct": 3.6, "hc_ppm": 293}, None) is False
    assert _evaluated_pass_fail(FuelType.GAS, {"co_pct": 0.77, "hc_ppm": 293}, False) is False


def test_reads_physical_system_disk_serial(monkeypatch):
    monkeypatch.setattr(workstation.sys, "platform", "win32")
    monkeypatch.setenv("SystemDrive", "D:")
    calls = []

    def run(command, **kwargs):
        calls.append((command, kwargs))
        return CompletedProcess(command, 0, "DISK-123\r\n", "")

    monkeypatch.setattr(workstation.subprocess, "run", run)
    assert workstation.physical_system_drive_serial() == "DISK-123"
    command, kwargs = calls[0]
    assert command[0] == "powershell.exe"
    assert "Get-Partition -DriveLetter D" in command[-1]
    assert "Get-Disk" in command[-1]
    assert "Get-PhysicalDisk" in command[-1]
    assert "Win32_LogicalDiskToPartition" in command[-1]
    assert "Win32_DiskDriveToDiskPartition" in command[-1]
    assert kwargs["timeout"] == 10


def test_missing_or_ambiguous_disk_serial_is_not_fabricated(monkeypatch):
    monkeypatch.setattr(workstation.sys, "platform", "win32")
    monkeypatch.setenv("SystemDrive", "C:")
    monkeypatch.setattr(
        workstation.subprocess, "run",
        lambda command, **kwargs: CompletedProcess(command, 2, "", ""),
    )
    assert workstation.physical_system_drive_serial() is None


def test_rejects_untrusted_system_drive_before_running_powershell(monkeypatch):
    monkeypatch.setattr(workstation.sys, "platform", "win32")
    monkeypatch.setenv("SystemDrive", "C:;Write-Host injected")
    monkeypatch.setattr(workstation.subprocess, "run", lambda *_args, **_kwargs: 1 / 0)
    assert workstation.physical_system_drive_serial() is None
