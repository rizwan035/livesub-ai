"""Background job orchestration: audio -> speech recognition -> translation -> sync -> save."""
from __future__ import annotations

import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from app.config import settings
from app.services import audio_service, subtitle_service, transcription_service, translation_service, video_service
from app.utils.errors import AppError, JobCancelled

log = logging.getLogger(__name__)

_executor: ThreadPoolExecutor | None = None
_cancel_flags: dict[str, threading.Event] = {}
_lock = threading.Lock()


def _get_executor() -> ThreadPoolExecutor:
    global _executor
    if _executor is None:
        _executor = ThreadPoolExecutor(max_workers=max(1, settings.max_concurrent_jobs), thread_name_prefix="job")
    return _executor


def submit(video_id: str, source: str, target: str) -> None:
    with _lock:
        _cancel_flags[video_id] = threading.Event()
    video_service.update_video(
        video_id, status="queued", stage="extracting_audio", progress=0, error=None, eta_seconds=None,
        message="Queued", requested_source=source, target_language=target, detected_language=None)
    _get_executor().submit(_run, video_id, source, target)


def cancel(video_id: str) -> None:
    ev = _cancel_flags.get(video_id)
    if ev:
        ev.set()
    else:
        raise AppError("No active processing job for this video", 409)


def _run(video_id: str, source: str, target: str) -> None:
    ev = _cancel_flags[video_id]
    cancelled = ev.is_set
    audio_path = settings.tmp_dir / f"{video_id}.wav"
    set_ = lambda **kw: video_service.update_video(video_id, **kw)  # noqa: E731
    try:
        row = video_service.get_video_row(video_id)
        video_path = Path(row["stored_path"])
        duration = row["duration"]
        if cancelled():
            raise JobCancelled()

        # 1. Extract audio
        set_(status="processing", stage="extracting_audio", progress=3, message="Extracting audio with FFmpeg")
        _, _, has_audio = audio_service.inspect_media(video_path)
        if not has_audio:
            raise AppError("This media file has no audio track, so there is nothing to transcribe.", 422)
        audio_service.extract_audio(video_path, audio_path, cancelled)

        # 2. Speech recognition
        set_(stage="recognizing_speech", progress=10, message="Loading speech model and recognizing speech")
        t0 = time.time()

        def on_asr(pos: float, total: float) -> None:
            frac = min(1.0, pos / total) if total else 0.0
            elapsed = time.time() - t0
            eta = (elapsed / frac) * (1 - frac) if frac > 0.05 and elapsed > 5 else None
            set_(progress=10 + 50 * frac, eta_seconds=eta, message="Recognizing speech")

        result = transcription_service.transcribe_audio(str(audio_path), source, on_asr, cancelled)
        src_lang = result.language if source == "auto" else source
        set_(detected_language=result.language, detected_probability=result.language_probability, eta_seconds=None)
        segments = subtitle_service.split_long_segments(result.segments)
        if not segments:
            raise AppError("No speech was detected in this media file.", 422)

        # 3. Translation
        set_(stage="translating", progress=60, message=f"Translating {src_lang} → {target}")

        def on_tr(f: float) -> None:
            set_(progress=60 + 30 * f)

        translated = translation_service.translate_texts(
            [s["text"] for s in segments], src_lang, target, on_tr, cancelled)
        for s, t in zip(segments, translated):
            s["translated"] = t

        # 4. Synchronize timestamps
        set_(stage="synchronizing", progress=92, message="Synchronizing timestamps")
        segments = subtitle_service.synchronize(segments, duration or result.duration)

        # 5. Finalize
        set_(stage="finalizing", progress=95, message="Finalizing subtitles")
        subtitle_service.save_transcript(video_id, segments, target)
        if video_path.suffix.lower() in (".mkv", ".mov"):
            preview = audio_service.make_preview(video_path, video_path.with_name("preview.mp4"))
            if preview:
                set_(preview_path=str(preview))
        set_(status="completed", stage="completed", progress=100, message="Subtitles ready",
             detected_language=src_lang)
        log.info("Job %s completed with %d segments", video_id, len(segments))
    except JobCancelled:
        set_(status="cancelled", message="Processing cancelled", eta_seconds=None)
        log.info("Job %s cancelled", video_id)
    except AppError as e:
        log.warning("Job %s failed: %s", video_id, e.message)
        set_(status="failed", error=e.message, message="Failed", eta_seconds=None)
    except Exception as e:  # noqa: BLE001
        log.exception("Job %s crashed", video_id)
        set_(status="failed", error=f"Unexpected error: {e}", message="Failed", eta_seconds=None)
    finally:
        audio_path.unlink(missing_ok=True)  # temporary storage cleanup
        with _lock:
            _cancel_flags.pop(video_id, None)
