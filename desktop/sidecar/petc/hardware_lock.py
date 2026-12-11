"""Stable, non-secret workstation fingerprint used by the cloud hardware lock."""
from __future__ import annotations
import hashlib
import platform
import uuid

def device_fingerprint() -> str:
    """Return only a SHA-256 digest; never upload serial values or MachineGuid."""
    machine_guid = ""
    if platform.system() == "Windows":
        try:
            import winreg
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\\Microsoft\\Cryptography") as key:
                machine_guid = str(winreg.QueryValueEx(key, "MachineGuid")[0])
        except OSError:
            pass
    return hashlib.sha256((machine_guid or f"{uuid.getnode()}:{platform.node()}:{platform.system()}").encode()).hexdigest()
