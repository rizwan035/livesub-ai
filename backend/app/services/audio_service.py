"""FFmpeg / FFprobe wrappers."""
from __future__ import annotations

import json
import logging
import subprocess
from pathlib import Path
from typing import Optional

from app.config import settings
from app.utils.errors import AppError, JobCancelled

log = logging.getLogger(__name__)


def probe(path: Path) -> dict:
    cmd = [settings.ffprobe_bin, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)]
    try:
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    except FileNotFoundError:
        raise AppError(f"FFprobe not found ('{settings.ffprobe_bin}'). Install FFmpeg and set FFPROBE_BIN.", 500)
    except subprocess.TimeoutExpired:
        raise AppError("Timed out while inspecting the media file", 422)
    if out.returncode != 0:
        raise AppError("The file is not readable media", 422)
    return json.loads(out.stdout or "{}")


def inspect_media(path: Path) -> tuple[Optional[float], bool, bool]:
    """Returns (duration_seconds, has_video, has_audio) for an audio or video file."""
    info = probe(path)
    streams = info.get("streams", [])
    has_video = any(s.get("codec_type") == "video" for s in streams)
    has_audio = any(s.get("codec_type") == "audio" for s in streams)
    if not has_video and not has_audio:
        raise AppError("The file does not contain an audio or video stream", 422)
    try:
        duration = float(info.get("format", {}).get("duration"))
    except (TypeError, ValueError):
        stream_durations = []
        for stream in streams:
            try:
                stream_durations.append(float(stream.get("duration")))
            except (TypeError, ValueError):
                continue
        duration = max(stream_durations, default=None)
    return duration, has_video, has_audio


def inspect_video(path: Path) -> tuple[Optional[float], bool]:
    """Returns (duration_seconds, has_audio) and requires a video stream."""
    duration, has_video, has_audio = inspect_media(path)
    if not has_video:
        raise AppError("The file does not contain a video stream", 422)
    return duration, has_audio


def extract_audio(video_path: Path, out_path: Path, is_cancelled=lambda: False) -> Path:
    """Extract 16 kHz mono PCM WAV (the format Whisper expects)."""
    cmd = [settings.ffmpeg_bin, "-y", "-v", "error", "-i", str(video_path), "-vn", "-ac", "1", "-ar", "16000",
           "-c:a", "pcm_s16le", str(out_path)]
    log.info("Extracting audio: %s", " ".join(cmd))
    try:
        proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    except FileNotFoundError:
        raise AppError(f"FFmpeg not found ('{settings.ffmpeg_bin}'). Install FFmpeg and set FFMPEG_BIN.", 500)
    while True:
        try:
            _, err = proc.communicate(timeout=0.5)
            break
        except subprocess.TimeoutExpired:
            if is_cancelled():
                proc.kill()
                proc.wait()
                raise JobCancelled()
    if proc.returncode != 0 or not out_path.exists():
        raise AppError(f"Audio extraction failed: {(err or '').strip()[-300:]}", 422)
    return out_path


def make_preview(video_path: Path, out_path: Path) -> Optional[Path]:
    """Browsers cannot play MKV (and some MOV). Remux to MP4, falling back to a transcode."""
    for args in (["-c", "copy"], ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac"]):
        cmd = [settings.ffmpeg_bin, "-y", "-v", "error", "-i", str(video_path), *args,
               "-movflags", "+faststart", str(out_path)]
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=3600)
        except (FileNotFoundError, subprocess.TimeoutExpired):
            return None
        if r.returncode == 0 and out_path.exists():
            return out_path
        out_path.unlink(missing_ok=True)
    return None
