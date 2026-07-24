from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

UPLOADS_DIR = Path(__file__).resolve().parents[3] / ".data" / "atp_uploads"
STATE_FILE = UPLOADS_DIR / "active_report.json"


def _ensure_dir() -> None:
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


def get_active_report() -> dict | None:
    if not STATE_FILE.exists():
        return None
    return json.loads(STATE_FILE.read_text(encoding="utf-8"))


def set_active_report(file_path: Path, filename: str) -> dict:
    _ensure_dir()
    payload = {
        "file_path": str(file_path),
        "filename": filename,
        "analyzed_at": datetime.now(timezone.utc).isoformat(),
    }
    STATE_FILE.write_text(json.dumps(payload), encoding="utf-8")
    return payload


def save_upload(filename: str, content: bytes) -> Path:
    _ensure_dir()
    safe_name = Path(filename).name
    destination = UPLOADS_DIR / safe_name
    destination.write_bytes(content)
    set_active_report(destination, safe_name)
    return destination


def resolve_sample_path() -> Path:
    project_root = Path(__file__).resolve().parents[3]
    candidates = [
        project_root.parent / "training_data" / "615train.csv",
        project_root / "training_data" / "615train.csv",
    ]
    for candidate in candidates:
        if candidate.exists():
            return candidate
    raise FileNotFoundError("Sample file training_data/615train.csv was not found.")


def activate_sample() -> dict:
    sample_path = resolve_sample_path()
    set_active_report(sample_path, sample_path.name)
    return get_active_report() or {}
