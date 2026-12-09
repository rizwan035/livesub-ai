from __future__ import annotations

import io
import tempfile
import wave
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, File, Form, UploadFile
from fastapi.concurrency import run_in_threadpool

from app.config import settings
from app.services import translation_service, transcription_service
from app.utils.errors import AppError
from app.utils.languages import LANGUAGE_CODES, is_supported

router = APIRouter(prefix="/api/live", tags=["live subtitles"])
MAX_AUDIO_BYTES = 1_000_000
MAX_AUDIO_SECONDS = 10
SAMPLE_RATE = 16_000


def _validate_wav(data: bytes) -> float:
    try:
        with wave.open(io.BytesIO(data), "rb") as wav:
            duration = wav.getnframes() / wav.getframerate()
            if wav.getnchannels() != 1 or wav.getsampwidth() != 2 or wav.getframerate() != SAMPLE_RATE:
                raise AppError("Live audio must be mono 16-bit PCM at 16 kHz.", 422)
            if duration <= 0 or duration > MAX_AUDIO_SECONDS:
                raise AppError(f"Live audio must be between 0 and {MAX_AUDIO_SECONDS} seconds.", 422)
    except (wave.Error, EOFError, ZeroDivisionError) as exc:
        raise AppError("Live audio must be a valid PCM WAV file.", 422) from exc
    return duration


@router.post("/translate")
async def translate_live_chunk(
    audio: UploadFile = File(...),
    source_language: str = Form(default="auto"),
    target_language: str = Form(...),
):
    if source_language != "auto" and not is_supported(source_language):
        raise AppError(f"Unsupported source language '{source_language}'.", 422)
    if not is_supported(target_language):
        raise AppError(f"Unsupported target language '{target_language}'.", 422)

    data = await audio.read(MAX_AUDIO_BYTES + 1)
    if len(data) > MAX_AUDIO_BYTES:
        raise AppError("Live audio chunk is too large.", 413)
    if not data:
        raise AppError("Live audio chunk is empty.", 422)
    duration = _validate_wav(data)

    settings.ensure_dirs()
    audio_path: Optional[Path] = None
    try:
        with tempfile.NamedTemporaryFile(
            prefix="live-", suffix=".wav", dir=settings.tmp_dir, delete=False
        ) as temp:
            audio_path = Path(temp.name)
            temp.write(data)

        transcription = await run_in_threadpool(
            transcription_service.transcribe_audio,
            str(audio_path),
            source_language,
            lambda _position, _total: None,
            lambda: False,
        )
        text = " ".join(segment.text.strip() for segment in transcription.segments if segment.text.strip())
        detected_language = (transcription.language or "").lower()
        if detected_language not in LANGUAGE_CODES:
            detected_language = source_language if source_language != "auto" else ""
        language_for_translation = (
            source_language if source_language != "auto" else detected_language or None
        )
        translated = ""
        if text:
            translations = await run_in_threadpool(
                translation_service.translate_texts,
                [text],
                language_for_translation,
                target_language,
            )
            translated = translations[0]

        return {
            "source_text": text,
            "translated_text": translated,
            "source_language": detected_language,
            "target_language": target_language,
            "duration": duration,
        }
    finally:
        if audio_path is not None:
            audio_path.unlink(missing_ok=True)
        await audio.close()
