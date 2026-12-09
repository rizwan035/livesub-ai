"""Video records, upload storage and housekeeping."""
from __future__ import annotations

import logging
import shutil
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

from app.config import settings
from app.models.db import connect
from app.utils.errors import AppError
from app.utils.languages import ALLOWED_EXTENSIONS, AUDIO_EXTENSIONS

log = logging.getLogger(__name__)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def new_video_id() -> str:
    return uuid.uuid4().hex[:12]


def validate_extension(filename: str) -> str:
    ext = Path(filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise AppError(
            f"Unsupported media type '{ext or 'unknown'}'. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
            415,
        )
    return ext


def media_type_for_extension(extension: str) -> str:
    return "audio" if extension.lower() in AUDIO_EXTENSIONS else "video"


def media_type_for_path(path: str | Path) -> str:
    return media_type_for_extension(Path(path).suffix)


def video_dir(video_id: str) -> Path:
    return settings.uploads_dir / video_id


def create_video(video_id: str, filename: str, stored_path: Path, size: int, duration: Optional[float]) -> None:
    ts = now_iso()
    with connect() as c:
        c.execute(
            "INSERT INTO videos (id, filename, stored_path, size_bytes, duration, status, stage, progress, message,"
            " created_at, updated_at) VALUES (?,?,?,?,?,'uploaded','uploaded',0,'Upload complete',?,?)",
            (video_id, filename, str(stored_path), size, duration, ts, ts),
        )


def get_video_row(video_id: str) -> dict[str, Any]:
    with connect() as c:
        row = c.execute("SELECT * FROM videos WHERE id=?", (video_id,)).fetchone()
        if not row:
            raise AppError("Video not found", 404)
        return dict(row)


def update_video(video_id: str, **fields: Any) -> None:
    if not fields:
        return
    fields["updated_at"] = now_iso()
    cols = ", ".join(f"{k}=?" for k in fields)
    with connect() as c:
        c.execute(f"UPDATE videos SET {cols} WHERE id=?", (*fields.values(), video_id))


def video_to_out(row: dict[str, Any]) -> dict[str, Any]:
    with connect() as c:
        langs = [r["lang"] for r in c.execute(
            "SELECT DISTINCT lang FROM translations WHERE video_id=? ORDER BY lang", (row["id"],))]
        count = c.execute("SELECT COUNT(*) n FROM segments WHERE video_id=?", (row["id"],)).fetchone()["n"]
    return {
        **{k: row[k] for k in (
            "id", "filename", "size_bytes", "duration", "status", "stage", "progress", "message", "error",
            "eta_seconds", "requested_source", "detected_language", "target_language", "created_at", "updated_at")},
        "languages": langs,
        "segment_count": count,
        "media_type": media_type_for_path(row["stored_path"]),
    }


def get_video_out(video_id: str) -> dict[str, Any]:
    return video_to_out(get_video_row(video_id))


def list_videos() -> list[dict[str, Any]]:
    with connect() as c:
        rows = [dict(r) for r in c.execute("SELECT * FROM videos ORDER BY created_at DESC")]
    return [video_to_out(r) for r in rows]


def playable_path(row: dict[str, Any]) -> Path:
    p = row.get("preview_path")
    if p and Path(p).exists():
        return Path(p)
    return Path(row["stored_path"])


def delete_video(video_id: str) -> None:
    row = get_video_row(video_id)
    if row["status"] in ("queued", "processing"):
        raise AppError("Cancel processing before deleting this video", 409)
    with connect() as c:
        c.execute("DELETE FROM translations WHERE video_id=?", (video_id,))
        c.execute("DELETE FROM segments WHERE video_id=?", (video_id,))
        c.execute("DELETE FROM videos WHERE id=?", (video_id,))
    shutil.rmtree(video_dir(video_id), ignore_errors=True)
    for f in settings.tmp_dir.glob(f"{video_id}*"):
        f.unlink(missing_ok=True)


def cleanup_storage() -> None:
    """Remove orphaned temp files and (optionally) expired projects."""
    cutoff = time.time() - settings.temp_cleanup_hours * 3600
    for f in settings.tmp_dir.glob("*"):
        try:
            if f.is_file() and f.stat().st_mtime < cutoff:
                f.unlink()
                log.info("Removed stale temp file %s", f.name)
        except OSError:
            pass
    # Mark jobs that were interrupted by a restart
    with connect() as c:
        c.execute(
            "UPDATE videos SET status='failed', error='Processing was interrupted by a server restart',"
            " updated_at=? WHERE status IN ('queued','processing')", (now_iso(),))
    if settings.video_retention_hours > 0:
        limit = (datetime.now(timezone.utc) - timedelta(hours=settings.video_retention_hours)).isoformat(timespec="seconds")
        with connect() as c:
            old = [r["id"] for r in c.execute("SELECT id FROM videos WHERE created_at < ?", (limit,))]
        for vid in old:
            try:
                delete_video(vid)
                log.info("Deleted expired project %s", vid)
            except AppError:
                pass
