"""End-to-end pipeline test with real FFmpeg and the real DB, using fake AI providers."""
import shutil
import subprocess
import time

import pytest

from app.ai.translation_provider import TranslationProvider
from app.ai.whisper_provider import RawSegment, TranscriptionResult, Word
from app.config import settings
from app.services import pipeline, subtitle_service, transcription_service, translation_service, video_service
from app.services import audio_service

pytestmark = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg required")


class FakeWhisper:
    def transcribe(self, path, language, on_progress, is_cancelled):
        segs = [RawSegment(0.5, 1.5, "Hello there", [Word(0.5, 1.5, " Hello there")]),
                RawSegment(2.0, 3.0, "How are you?", [Word(2.0, 3.0, " How are you?")])]
        for s in segs:
            on_progress(s.end, 4.0)
        return TranscriptionResult("en" if language is None else language, 0.99, 4.0, segs)


class FakeTranslator(TranslationProvider):
    name = "fake"

    def translate_batch(self, texts, source, target):
        return [f"[{target}] {t}" for t in texts]


@pytest.mark.parametrize(("extension", "with_video"), [(".mp4", True), (".wav", False)])
def test_full_pipeline(monkeypatch, tmp_path, extension, with_video):
    src = tmp_path / f"in{extension}"
    if with_video:
        command = ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=d=4:s=160x120:r=10",
                   "-f", "lavfi", "-i", "sine=f=440:d=4", "-shortest", "-c:v", "libx264", "-c:a", "aac", str(src)]
    else:
        command = ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=f=440:d=4",
                   "-c:a", "pcm_s16le", str(src)]
    subprocess.run(command, check=True)
    duration, has_video, has_audio = audio_service.inspect_media(src)
    assert has_video is with_video
    assert has_audio and 3.5 < duration < 4.5

    settings.ensure_dirs()
    vid = "pipevideo" if with_video else "pipeaudio"
    video_service.video_dir(vid).mkdir(parents=True, exist_ok=True)
    stored = video_service.video_dir(vid) / f"original{extension}"
    shutil.copy(src, stored)
    video_service.create_video(vid, src.name, stored, stored.stat().st_size, duration)

    monkeypatch.setattr(transcription_service, "whisper_provider", FakeWhisper())
    monkeypatch.setattr(transcription_service.transcribe_audio, "__defaults__", (FakeWhisper(),))
    monkeypatch.setattr(translation_service, "get_translation_provider", lambda *_: FakeTranslator())

    pipeline.submit(vid, "auto", "kn")
    for _ in range(100):
        row = video_service.get_video_row(vid)
        if row["status"] in ("completed", "failed", "cancelled"):
            break
        time.sleep(0.2)
    assert row["status"] == "completed", row["error"]
    assert row["progress"] == 100 and row["detected_language"] == "en"
    segs = subtitle_service.load_segments(vid, "kn", "en")
    assert [s["id"] for s in segs] == ["segment_001", "segment_002"]
    assert segs[0]["translated_text"] == "[kn] Hello there"
    assert video_service.get_video_out(vid)["media_type"] == ("video" if with_video else "audio")
    assert not (settings.tmp_dir / f"{vid}.wav").exists()  # temp audio cleaned
