"""Private IRDS evidence location; never represented by a public TestPhoto row."""

import os
from pathlib import Path


MAX_IRDS_IMAGE_BYTES = 16_777_215  # MySQL MEDIUMBLOB limit


def irds_evidence_path(test_id: str) -> Path:
    if not test_id or Path(test_id).name != test_id or test_id in (".", ".."):
        raise ValueError("invalid test ID")
    return Path(os.environ.get("PETC_DATA_DIR", ".")) / "photos" / test_id / "irds-evidence.jpg"
