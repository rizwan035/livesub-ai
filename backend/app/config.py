"""Environment-driven configuration (no heavy dependencies)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

try:
    from dotenv import load_dotenv

    load_dotenv()
except Exception:  # pragma: no cover
    pass


def _bool(name: str, default: bool) -> bool:
    v = os.getenv(name)
    return default if v is None else v.strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except ValueError:
        return default


@dataclass
class Settings:
    app_env: str = field(default_factory=lambda: os.getenv("APP_ENV", "development"))
    cors_origins: list[str] = field(
        default_factory=lambda: [
            o.strip()
            for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
            if o.strip()
        ]
    )
    max_upload_mb: int = field(default_factory=lambda: _int("MAX_UPLOAD_MB", 500))
    storage_dir: Path = field(default_factory=lambda: Path(os.getenv("STORAGE_DIR", "./storage")).resolve())
    log_level: str = field(default_factory=lambda: os.getenv("LOG_LEVEL", "INFO"))
    temp_cleanup_hours: int = field(default_factory=lambda: _int("TEMP_CLEANUP_HOURS", 6))
    video_retention_hours: int = field(default_factory=lambda: _int("VIDEO_RETENTION_HOURS", 0))
    max_concurrent_jobs: int = field(default_factory=lambda: _int("MAX_CONCURRENT_JOBS", 1))

    ffmpeg_bin: str = field(default_factory=lambda: os.getenv("FFMPEG_BIN", "ffmpeg"))
    ffprobe_bin: str = field(default_factory=lambda: os.getenv("FFPROBE_BIN", "ffprobe"))

    whisper_model: str = field(default_factory=lambda: os.getenv("WHISPER_MODEL", "small"))
    whisper_device: str = field(default_factory=lambda: os.getenv("WHISPER_DEVICE", "auto"))
    whisper_compute_type: str = field(default_factory=lambda: os.getenv("WHISPER_COMPUTE_TYPE", "int8"))
    whisper_beam_size: int = field(default_factory=lambda: _int("WHISPER_BEAM_SIZE", 5))
    whisper_word_timestamps: bool = field(default_factory=lambda: _bool("WHISPER_WORD_TIMESTAMPS", True))
    whisper_model_dir: str = field(default_factory=lambda: os.getenv("WHISPER_MODEL_DIR", "./storage/models"))

    translation_provider: str = field(default_factory=lambda: os.getenv("TRANSLATION_PROVIDER", "libretranslate"))
    google_free_delay: float = field(default_factory=lambda: float(os.getenv("GOOGLE_FREE_DELAY", "0.35")))
    google_api_key: str = field(default_factory=lambda: os.getenv("GOOGLE_TRANSLATE_API_KEY", ""))
    libretranslate_url: str = field(default_factory=lambda: os.getenv("LIBRETRANSLATE_URL", "http://localhost:5000"))
    libretranslate_api_key: str = field(default_factory=lambda: os.getenv("LIBRETRANSLATE_API_KEY", ""))
    nllb_model: str = field(default_factory=lambda: os.getenv("NLLB_MODEL", "facebook/nllb-200-distilled-600M"))

    @property
    def uploads_dir(self) -> Path:
        return self.storage_dir / "uploads"

    @property
    def tmp_dir(self) -> Path:
        return self.storage_dir / "tmp"

    @property
    def db_path(self) -> Path:
        return self.storage_dir / "livesub.db"

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    def ensure_dirs(self) -> None:
        for d in (self.storage_dir, self.uploads_dir, self.tmp_dir):
            d.mkdir(parents=True, exist_ok=True)


settings = Settings()
