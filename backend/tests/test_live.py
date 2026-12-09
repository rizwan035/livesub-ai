import io
import wave
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.api import live
from app.main import app


def _wav_chunk(seconds=1):
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(16_000)
        wav.writeframes(b"\0\0" * (16_000 * seconds))
    return buffer.getvalue()


def test_live_translation_transcribes_and_translates(monkeypatch):
    calls = {}

    def transcribe(path, source, _progress, _cancelled):
        calls["source"] = source
        return SimpleNamespace(
            language="en",
            segments=[SimpleNamespace(text=" Hello "), SimpleNamespace(text="there ")],
        )

    def translate(texts, source, target):
        calls["translation"] = (texts, source, target)
        return ["नमस्ते"]

    monkeypatch.setattr(live.transcription_service, "transcribe_audio", transcribe)
    monkeypatch.setattr(live.translation_service, "translate_texts", translate)

    with TestClient(app) as client:
        response = client.post(
            "/api/live/translate",
            files={"audio": ("chunk.wav", _wav_chunk(), "audio/wav")},
            data={"source_language": "auto", "target_language": "hi"},
        )

    assert response.status_code == 200, response.text
    assert response.json() == {
        "source_text": "Hello there",
        "translated_text": "नमस्ते",
        "source_language": "en",
        "target_language": "hi",
        "duration": 1.0,
    }
    assert calls["source"] == "auto"
    assert calls["translation"] == (["Hello there"], "en", "hi")


def test_live_translation_rejects_invalid_wav_and_language():
    with TestClient(app) as client:
        invalid_wav = client.post(
            "/api/live/translate",
            files={"audio": ("chunk.wav", b"not wav", "audio/wav")},
            data={"target_language": "hi"},
        )
        invalid_language = client.post(
            "/api/live/translate",
            files={"audio": ("chunk.wav", _wav_chunk(), "audio/wav")},
            data={"source_language": "xx", "target_language": "hi"},
        )
        too_long = client.post(
            "/api/live/translate",
            files={"audio": ("chunk.wav", _wav_chunk(seconds=11), "audio/wav")},
            data={"target_language": "hi"},
        )
        too_large = client.post(
            "/api/live/translate",
            files={"audio": ("chunk.wav", b"\0" * (live.MAX_AUDIO_BYTES + 1), "audio/wav")},
            data={"target_language": "hi"},
        )

    assert invalid_wav.status_code == 422
    assert invalid_language.status_code == 422
    assert too_long.status_code == 422
    assert too_large.status_code == 413
