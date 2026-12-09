from types import SimpleNamespace as NS

from app.services import subtitle_service as ss
from app.utils.timefmt import srt_time, vtt_time


def test_timestamp_formats():
    assert srt_time(1.2) == "00:00:01,200"
    assert vtt_time(3725.5) == "01:02:05.500"
    assert srt_time(-1) == "00:00:00,000"


def test_srt_vtt_json_export():
    segs = [{"id": "segment_001", "start": 1.2, "end": 4.8, "original_text": "Hello, how are you?",
             "translated_text": "ನಮಸ್ಕಾರ, ಹೇಗಿದ್ದೀರಿ?", "source_language": "en", "target_language": "kn"}]
    srt = ss.to_srt(segs)
    assert srt.startswith("1\n00:00:01,200 --> 00:00:04,800\nನಮಸ್ಕಾರ")
    assert ss.to_srt(segs, "original").splitlines()[2] == "Hello, how are you?"
    assert ss.to_vtt(segs).startswith("WEBVTT")
    assert "00:00:01.200 --> 00:00:04.800" in ss.to_vtt(segs)
    assert "ನಮಸ್ಕಾರ" in ss.to_json(segs)


def test_split_long_segment_on_words():
    words = [NS(start=i * 1.0, end=i * 1.0 + 0.9, text=f" w{i}") for i in range(14)]
    seg = NS(start=0, end=13.9, text=" ".join(w.text.strip() for w in words), words=words)
    out = ss.split_long_segments([seg])
    assert len(out) >= 2
    assert all(o["end"] - o["start"] <= ss.MAX_SEG_SECONDS + 1 for o in out)


def test_synchronize_fixes_overlap_and_clamps():
    segs = [{"start": 0, "end": 5, "text": "a"}, {"start": 3, "end": 4, "text": "b"},
            {"start": 9.9, "end": 12, "text": "c"}, {"start": 1, "end": 2, "text": "  "}]
    out = ss.synchronize(segs, 10.0)
    assert [s["text"] for s in out] == ["a", "b", "c"]
    assert out[0]["end"] <= out[1]["start"]
    assert out[2]["end"] <= 10.0 + ss.MIN_SEG_SECONDS


def test_edit_roundtrip():
    from app.models.db import connect
    from app.services import video_service as vs
    with connect() as c:
        c.execute("INSERT INTO videos (id, filename, stored_path, size_bytes, created_at, updated_at, status)"
                  " VALUES ('t1','a.mp4','x',1,'now','now','completed')")
    ss.save_transcript("t1", [{"start": 0, "end": 1, "text": "hi", "translated": "hola"},
                              {"start": 1, "end": 2, "text": "bye", "translated": "adios"}], "es")
    ss.save_translation("t1", "fr", {"segment_001": "salut", "segment_002": "au revoir"})
    ss.replace_edited("t1", "es", [
        {"id": "segment_002", "start": 1, "end": 2, "original_text": "bye!", "translated_text": "adiós"},
        {"id": None, "start": 5, "end": 6, "original_text": "new", "translated_text": "nuevo"}])
    segs = ss.load_segments("t1", "es", "en")
    assert [s["translated_text"] for s in segs] == ["adiós", "nuevo"]
    fr = ss.load_segments("t1", "fr", "en")
    assert fr[0]["translated_text"] == "au revoir"  # surviving segment keeps its other-language text
    assert fr[1]["translated_text"] == ""
    assert vs.get_video_out("t1")["languages"] == ["es", "fr"]
