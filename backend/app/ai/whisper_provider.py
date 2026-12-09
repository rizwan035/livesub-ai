"""faster-whisper speech recognition provider."""
from __future__ import annotations

import logging
import threading
from dataclasses import dataclass, field
from typing import Callable, Optional

from app.config import settings
from app.utils.errors import AppError, JobCancelled

log = logging.getLogger(__name__)


@dataclass
class Word:
    start: float
    end: float
    text: str


@dataclass
class RawSegment:
    start: float
    end: float
    text: str
    words: list[Word] = field(default_factory=list)


@dataclass
class TranscriptionResult:
    language: str
    language_probability: float
    duration: float
    segments: list[RawSegment]


class WhisperProvider:
    def __init__(self) -> None:
        self._model = None
        self._lock = threading.Lock()

    def _get_model(self):
        with self._lock:
            if self._model is None:
                try:
                    from faster_whisper import WhisperModel
                except ImportError as e:  # pragma: no cover
                    raise AppError("faster-whisper is not installed. Run: pip install -r requirements.txt", 500) from e
                log.info("Loading Whisper model '%s' (device=%s, compute=%s)",
                         settings.whisper_model, settings.whisper_device, settings.whisper_compute_type)
                self._model = WhisperModel(
                    settings.whisper_model,
                    device=settings.whisper_device,
                    compute_type=settings.whisper_compute_type,
                    download_root=settings.whisper_model_dir,
                )
            return self._model

    def transcribe(
        self,
        audio_path: str,
        language: Optional[str],
        on_progress: Callable[[float, float], None],
        is_cancelled: Callable[[], bool],
    ) -> TranscriptionResult:
        """`language=None` triggers automatic language detection. `on_progress(position, duration)`."""
        model = self._get_model()
        segments_iter, info = model.transcribe(
            audio_path,
            language=language,
            task="transcribe",
            beam_size=settings.whisper_beam_size,
            vad_filter=True,
            word_timestamps=settings.whisper_word_timestamps,
        )
        duration = float(info.duration or 0)
        out: list[RawSegment] = []
        for seg in segments_iter:  # lazy generator: decoding happens here
            if is_cancelled():
                raise JobCancelled()
            words = [Word(w.start, w.end, w.word) for w in (seg.words or [])]
            out.append(RawSegment(float(seg.start), float(seg.end), seg.text.strip(), words))
            on_progress(float(seg.end), duration)
        return TranscriptionResult(info.language, float(info.language_probability or 0), duration, out)


whisper_provider = WhisperProvider()
