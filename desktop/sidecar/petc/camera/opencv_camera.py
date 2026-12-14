"""
OpenCV-backed camera capture for production use.

On macOS this hits AVFoundation, on Windows it hits Media Foundation / DirectShow,
on Linux it hits V4L2 — all transparently via cv2.VideoCapture. The device index
is configurable via app_settings (camera.device, default 0).

The Electron renderer owns the live WebRTC preview and submits its captured
verification photo to the sidecar. On cameras that allow only one client, an
OpenCV handle kept open by the sidecar prevents that preview from starting.
``open()`` therefore validates the configured device and immediately releases
it. The legacy sidecar capture endpoint opens the device only for its own
single still capture.
"""
from __future__ import annotations

import logging
import json
import subprocess
import sys
import threading
from datetime import datetime, timezone

from .capture import CameraCapture, CaptureError, Photo

logger = logging.getLogger(__name__)

_WARMUP_FRAMES = 5
_JPEG_QUALITY = 90


class OpenCvCameraCapture(CameraCapture):
    """Capture stills from a local camera via OpenCV."""

    def __init__(self, device_index: int = 0, camera_id: str | None = None) -> None:
        self._device_index = device_index
        self._camera_id = camera_id or f"opencv-cam-{device_index}"
        # A handle is only retained if a compatible caller supplies one.  The
        # normal renderer-backed workflow must not monopolize the webcam.
        self._cap = None
        self._lock = threading.Lock()

    def open(self) -> None:
        import cv2  # imported lazily so the sidecar can boot even if opencv is missing

        cap = cv2.VideoCapture(self._device_index)
        if not cap.isOpened():
            cap.release()
            raise CaptureError(f"Could not open camera at index {self._device_index}")
        try:
            for _ in range(_WARMUP_FRAMES):
                cap.read()
        finally:
            cap.release()
        logger.info("OpenCvCamera validated: %s (device %d)", self._camera_id, self._device_index)

    def close(self) -> None:
        with self._lock:
            if self._cap is not None:
                self._cap.release()
                self._cap = None

    def capture(self) -> Photo:
        import cv2

        with self._lock:
            cap = self._cap
            close_after_capture = cap is None
            if cap is None:
                cap = cv2.VideoCapture(self._device_index)
                if not cap.isOpened():
                    cap.release()
                    raise CaptureError(f"Could not open camera at index {self._device_index}")
            try:
                ok, frame = cap.read()
                if not ok or frame is None:
                    raise CaptureError("Camera read failed — device may have been unplugged")
                ok, buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), _JPEG_QUALITY])
                if not ok:
                    raise CaptureError("JPEG encode failed")
                return Photo(
                    data=bytes(buf),
                    mime_type="image/jpeg",
                    captured_at=datetime.now(timezone.utc),
                    camera_id=self._camera_id,
                )
            finally:
                if close_after_capture:
                    cap.release()


def list_available_cameras(max_index: int = 9) -> list[dict]:
    """Probe device indices 0..max_index and return ones that opened successfully.

    Each entry: {"index": N, "label": "Camera N", "resolution": "WxH"}.
    Returns [] if cv2 isn't installed."""
    try:
        import cv2
    except ImportError:
        return []

    found: list[dict] = []
    backend = cv2.CAP_DSHOW if sys.platform == "win32" else cv2.CAP_ANY
    for idx in range(max_index + 1):
        cap = cv2.VideoCapture(idx, backend)
        if not cap.isOpened():
            cap.release()
            continue
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        found.append({
            "index": idx,
            "label": f"Camera {idx}",
            "resolution": f"{width}x{height}" if width and height else "unknown",
        })
        cap.release()
    return found


def list_windows_camera_devices() -> list[dict]:
    """Return present Windows Camera/Image devices from Device Manager.

    Windows does not expose a stable mapping from a Device Manager camera to
    an OpenCV index. The settings UI therefore displays both: select a tested
    OpenCV index for capture, while the Device Manager list identifies the
    physical camera and any disabled/error state.
    """
    if sys.platform != "win32":
        return []
    command = (
        "Get-PnpDevice -PresentOnly | "
        "Where-Object { $_.Class -in @('Camera','Image') } | "
        "Select-Object FriendlyName,InstanceId,Status,Class | ConvertTo-Json -Compress"
    )
    try:
        result = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", command],
            capture_output=True,
            text=True,
            timeout=6,
            check=False,
        )
        if result.returncode != 0 or not result.stdout.strip():
            return []
        payload = json.loads(result.stdout)
        rows = payload if isinstance(payload, list) else [payload]
        return [
            {
                "name": str(row.get("FriendlyName") or "Windows camera"),
                "status": str(row.get("Status") or "Unknown"),
                "class": str(row.get("Class") or "Camera"),
                "instance_id": str(row.get("InstanceId") or ""),
            }
            for row in rows
            if isinstance(row, dict)
        ]
    except (OSError, subprocess.SubprocessError, json.JSONDecodeError):
        logger.debug("Windows Device Manager camera scan failed", exc_info=True)
        return []
