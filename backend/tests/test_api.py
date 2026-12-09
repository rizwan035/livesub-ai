import shutil
import subprocess

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


def test_health_and_languages():
    with TestClient(app) as c:
        assert c.get("/health").json()["status"] == "ok"
        langs = c.get("/api/languages").json()
        assert {l["code"] for l in langs["languages"]} == {"kn", "ml", "ta", "en", "hi", "es", "fr"}


def test_upload_rejects_bad_type_and_garbage():
    with TestClient(app) as c:
        r = c.post("/api/videos/upload", files={"file": ("a.txt", b"hello", "text/plain")})
        assert r.status_code == 415
        r = c.post("/api/videos/upload", files={"file": ("a.mp4", b"not a video", "video/mp4")})
        assert r.status_code == 422


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg required")
def test_audio_upload_creates_streamable_audio_project(tmp_path):
    source = tmp_path / "tone.wav"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
         "-c:a", "pcm_s16le", str(source)],
        check=True,
    )
    with TestClient(app) as c:
        uploaded = c.post(
            "/api/videos/upload",
            files={"file": ("tone.wav", source.read_bytes(), "audio/wav")},
        )
        assert uploaded.status_code == 200, uploaded.text
        project = uploaded.json()
        assert project["media_type"] == "audio"
        assert project["duration"] == pytest.approx(1, abs=0.1)

        streamed = c.get(
            f"/api/videos/{project['id']}/stream",
            headers={"Range": "bytes=0-31"},
        )
        assert streamed.status_code == 206
        assert streamed.headers["content-type"].startswith("audio/")
        assert len(streamed.content) == 32


def test_unknown_video_404():
    with TestClient(app) as c:
        assert c.get("/api/videos/nope/status").status_code == 404
