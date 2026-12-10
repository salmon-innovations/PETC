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

    command = (
        f"$disk = Get-Partition -DriveLetter {drive_letter} -ErrorAction Stop | "
        "Get-Disk -ErrorAction Stop; "
        "if ($disk.Count -ne 1 -or [string]::IsNullOrWhiteSpace($disk.SerialNumber)) "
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
