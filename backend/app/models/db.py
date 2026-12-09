"""SQLite persistence layer (stdlib sqlite3, one short-lived connection per call)."""
from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from typing import Iterator

from app.config import settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS videos (
    id TEXT PRIMARY KEY,
    filename TEXT NOT NULL,
    stored_path TEXT NOT NULL,
    preview_path TEXT,
    size_bytes INTEGER NOT NULL,
    duration REAL,
    status TEXT NOT NULL DEFAULT 'uploaded',
    stage TEXT NOT NULL DEFAULT 'uploaded',
    progress REAL NOT NULL DEFAULT 0,
    message TEXT,
    error TEXT,
    eta_seconds REAL,
    requested_source TEXT,
    detected_language TEXT,
    detected_probability REAL,
    target_language TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS segments (
    video_id TEXT NOT NULL,
    idx INTEGER NOT NULL,
    seg_id TEXT NOT NULL,
    start REAL NOT NULL,
    "end" REAL NOT NULL,
    original_text TEXT NOT NULL,
    PRIMARY KEY (video_id, seg_id),
    FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS translations (
    video_id TEXT NOT NULL,
    seg_id TEXT NOT NULL,
    lang TEXT NOT NULL,
    text TEXT NOT NULL,
    PRIMARY KEY (video_id, seg_id, lang),
    FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);
"""


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(settings.db_path, timeout=30, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    settings.ensure_dirs()
    with connect() as conn:
        conn.executescript(SCHEMA)
