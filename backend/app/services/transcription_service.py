from __future__ import annotations

from typing import Callable, Optional

from app.ai.whisper_provider import TranscriptionResult, whisper_provider


def transcribe_audio(
    audio_path: str,
    source_language: str,
    on_progress: Callable[[float, float], None],
    is_cancelled: Callable[[], bool],
    provider=whisper_provider,
) -> TranscriptionResult:
    lang: Optional[str] = None if source_language in ("", "auto", None) else source_language
    return provider.transcribe(audio_path, lang, on_progress, is_cancelled)
