from __future__ import annotations

import sys
from types import SimpleNamespace

from petc.camera.opencv_camera import OpenCvCameraCapture


class FakeCapture:
    def __init__(self) -> None:
        self.read_count = 0
        self.released = False

    def isOpened(self) -> bool:
        return True

    def read(self):
        self.read_count += 1
        return True, b"frame"

    def release(self) -> None:
        self.released = True


def test_open_validates_and_releases_camera_for_renderer(monkeypatch):
    captures: list[FakeCapture] = []

    def open_camera(_index: int) -> FakeCapture:
        capture = FakeCapture()
        captures.append(capture)
        return capture

    monkeypatch.setitem(sys.modules, "cv2", SimpleNamespace(VideoCapture=open_camera))

    camera = OpenCvCameraCapture(device_index=0)
    camera.open()

    assert len(captures) == 1
    assert captures[0].read_count == 5
    assert captures[0].released is True
    assert camera._cap is None


def test_legacy_capture_opens_and_releases_temporary_camera(monkeypatch):
    captures: list[FakeCapture] = []

    def open_camera(_index: int) -> FakeCapture:
        capture = FakeCapture()
        captures.append(capture)
        return capture

    fake_cv2 = SimpleNamespace(
        VideoCapture=open_camera,
        IMWRITE_JPEG_QUALITY=1,
        imencode=lambda _extension, _frame, _options: (True, bytearray(b"jpeg")),
    )
    monkeypatch.setitem(sys.modules, "cv2", fake_cv2)

    photo = OpenCvCameraCapture(device_index=0).capture()

    assert photo.data == b"jpeg"
    assert len(captures) == 1
    assert captures[0].released is True
