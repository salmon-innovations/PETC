"""Private IRDS evidence location; never represented by a public TestPhoto row."""

import os
import re
from pathlib import Path


MAX_IRDS_IMAGE_BYTES = 16_777_215  # MySQL MEDIUMBLOB limit


def test_photo_directory(test_id: str) -> Path:
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", test_id):
        raise ValueError("invalid test ID")
    photo_root = (Path(os.environ.get("PETC_DATA_DIR", ".")) / "photos").resolve()
    directory = (photo_root / test_id).resolve()
    if directory.parent != photo_root:
        raise ValueError("test photo directory is outside the photo storage root")
    return directory


def irds_evidence_path(test_id: str) -> Path:
    return test_photo_directory(test_id) / "irds-evidence.jpg"
