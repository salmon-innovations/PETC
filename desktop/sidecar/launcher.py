"""PyInstaller entry point that preserves the ``petc`` package context."""

import sys

from petc.service import run


def _check_camera() -> None:
    """Exercise the packaged camera libraries without a physical camera."""
    import cv2
    import numpy as np

    frame = np.zeros((8, 8, 3), dtype=np.uint8)
    ok, jpeg = cv2.imencode(".jpg", frame)
    if not ok or jpeg.size == 0:
        raise RuntimeError("OpenCV could not encode a JPEG")
    print(f"Camera library check passed (OpenCV {cv2.__version__}, NumPy {np.__version__})")


if __name__ == "__main__":
    if sys.argv[1:] == ["--check-camera"]:
        _check_camera()
    else:
        run()
