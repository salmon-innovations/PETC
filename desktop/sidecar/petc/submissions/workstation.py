"""Read the PETC workstation's physical system-drive serial for IRDS evidence."""

import logging
import os
import re
import subprocess
import sys


logger = logging.getLogger(__name__)


def physical_system_drive_serial() -> str | None:
    """Return the Windows system disk serial, never a volume or cloud-host ID."""
    if sys.platform != "win32":
        return None

    system_drive = os.environ.get("SystemDrive", "C:")
    drive_letter = system_drive[:1].upper()
    if not re.fullmatch(r"[A-Z]", drive_letter) or system_drive[1:] != ":":
        logger.warning("Cannot identify the Windows system drive")
        return None

    # Get-Disk is preferred because it follows the system partition directly.
    # Some Windows storage drivers expose the system disk only through CIM,
    # however.  The association fallback still resolves the physical disk that
    # owns the system volume; it never substitutes a volume serial or a made-up
    # workstation value.
    command = (
        f"$partition = Get-Partition -DriveLetter {drive_letter} -ErrorAction Stop; "
        "$disk = Get-Disk -Number $partition.DiskNumber -ErrorAction SilentlyContinue; "
        "if ($null -eq $disk -or [string]::IsNullOrWhiteSpace($disk.SerialNumber)) { "
        f"$logical = Get-CimInstance Win32_LogicalDisk -Filter \"DeviceID='{drive_letter}:'\" -ErrorAction Stop; "
        "$partition = $logical | Get-CimAssociatedInstance -Association Win32_LogicalDiskToPartition -ErrorAction Stop; "
        "$disk = $partition | Get-CimAssociatedInstance -Association Win32_DiskDriveToDiskPartition -ErrorAction Stop }; "
        # DETCIT compatibility: storage spaces may expose a serial through
        # Get-PhysicalDisk even when Get-Disk/CIM does not. It is safe only
        # when Windows reports one physical disk, which must own the system
        # volume; never choose an arbitrary first disk on multi-disk machines.
        "if (@($disk).Count -ne 1 -or [string]::IsNullOrWhiteSpace($disk.SerialNumber)) { "
        "$physical = @(Get-PhysicalDisk -ErrorAction SilentlyContinue | Where-Object { -not [string]::IsNullOrWhiteSpace($_.SerialNumber) }); "
        "if ($physical.Count -eq 1) { $disk = $physical[0] } }; "
        "if (@($disk).Count -ne 1 -or [string]::IsNullOrWhiteSpace($disk.SerialNumber)) "
        "{ exit 2 }; $disk.SerialNumber.Trim()"
    )
    try:
        result = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", command],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        logger.warning("Could not read workstation disk serial: %s", exc)
        return None
    if result.returncode != 0:
        logger.warning("Windows did not provide one physical system-drive serial")
        return None
    serial = result.stdout.strip()
    return serial if serial and "\n" not in serial and "\r" not in serial else None
