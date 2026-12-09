"""Segment building/cleanup, persistence and SRT/VTT/JSON export. Pure logic + DB access."""
from __future__ import annotations

import json
import re
from typing import Any, Iterable, Optional

from app.models.db import connect
from app.utils.timefmt import srt_time, vtt_time

MAX_SEG_SECONDS = 6.0
MAX_SEG_CHARS = 84
MIN_SEG_SECONDS = 0.6
_SENTENCE_END = re.compile(r"[.!?।॥…]$")


# ---------- building ----------
def split_long_segments(raw: Iterable[Any]) -> list[dict]:
    """Split long Whisper segments on word timestamps so subtitles stay readable."""
    out: list[dict] = []
    for seg in raw:
        words = list(getattr(seg, "words", []) or [])
        text = seg.text.strip()
        too_long = (seg.end - seg.start) > MAX_SEG_SECONDS or len(text) > MAX_SEG_CHARS
        if not words or not too_long:
            out.append({"start": seg.start, "end": seg.end, "text": text})
            continue
        cur: list = []
        for w in words:
            cur.append(w)
            cur_text = "".join(x.text for x in cur).strip()
            dur = cur[-1].end - cur[0].start
            soft_break = _SENTENCE_END.search(cur_text) and dur > 1.5
            if dur >= MAX_SEG_SECONDS or len(cur_text) >= MAX_SEG_CHARS or soft_break:
                out.append({"start": cur[0].start, "end": cur[-1].end, "text": cur_text})
                cur = []
        if cur:
            out.append({"start": cur[0].start, "end": cur[-1].end, "text": "".join(x.text for x in cur).strip()})
    return out


def synchronize(segments: list[dict], duration: Optional[float]) -> list[dict]:
    """Sort, drop empties, clamp to the video length, remove overlaps and enforce a minimum duration."""
    segs = [dict(s) for s in segments if s["text"].strip()]
    segs.sort(key=lambda s: s["start"])
    for i, s in enumerate(segs):
        s["start"] = max(0.0, float(s["start"]))
        s["end"] = float(s["end"])
        if duration:
            s["start"] = min(s["start"], duration)
            s["end"] = min(s["end"], duration)
        if s["end"] - s["start"] < MIN_SEG_SECONDS:
            s["end"] = s["start"] + MIN_SEG_SECONDS
        if i + 1 < len(segs):
            nxt = segs[i + 1]["start"]
            if s["end"] > nxt:
                s["end"] = max(s["start"] + 0.05, nxt)
        s["start"] = round(s["start"], 3)
        s["end"] = round(s["end"], 3)
    return segs


def seg_id(n: int) -> str:
    return f"segment_{n:03d}"


# ---------- persistence ----------
def save_transcript(video_id: str, segments: list[dict], target_lang: str) -> None:
    """segments: dicts with start, end, text, translated."""
    with connect() as c:
        c.execute("DELETE FROM translations WHERE video_id=?", (video_id,))
        c.execute("DELETE FROM segments WHERE video_id=?", (video_id,))
        for i, s in enumerate(segments, 1):
            sid = seg_id(i)
            c.execute('INSERT INTO segments (video_id, idx, seg_id, start, "end", original_text) VALUES (?,?,?,?,?,?)',
                      (video_id, i, sid, s["start"], s["end"], s["text"]))
            c.execute("INSERT INTO translations (video_id, seg_id, lang, text) VALUES (?,?,?,?)",
                      (video_id, sid, target_lang, s.get("translated", "")))


def save_translation(video_id: str, lang: str, translated: dict[str, str]) -> None:
    with connect() as c:
        c.execute("DELETE FROM translations WHERE video_id=? AND lang=?", (video_id, lang))
        for sid, text in translated.items():
            c.execute("INSERT INTO translations (video_id, seg_id, lang, text) VALUES (?,?,?,?)",
                      (video_id, sid, lang, text))


def load_original(video_id: str) -> list[dict]:
    with connect() as c:
        rows = c.execute('SELECT seg_id, start, "end", original_text FROM segments WHERE video_id=? ORDER BY idx',
                         (video_id,)).fetchall()
    return [{"id": r["seg_id"], "start": r["start"], "end": r["end"], "original_text": r["original_text"]} for r in rows]


def load_segments(video_id: str, lang: str, source_language: str) -> list[dict]:
    with connect() as c:
        rows = c.execute(
            'SELECT s.seg_id, s.start, s."end", s.original_text, t.text AS translated FROM segments s '
            "LEFT JOIN translations t ON t.video_id=s.video_id AND t.seg_id=s.seg_id AND t.lang=? "
            "WHERE s.video_id=? ORDER BY s.idx", (lang, video_id)).fetchall()
    return [{
        "id": r["seg_id"], "start": r["start"], "end": r["end"], "original_text": r["original_text"],
        "translated_text": r["translated"] if r["translated"] is not None else "",
        "source_language": source_language, "target_language": lang,
    } for r in rows]


def replace_edited(video_id: str, lang: str, items: list[dict]) -> None:
    """Persist editor changes: originals + the translation for `lang`.
    Translations of other languages are kept for surviving segment ids."""
    items = sorted(items, key=lambda s: (s["start"], s["end"]))
    with connect() as c:
        old = {r["seg_id"] for r in c.execute("SELECT seg_id FROM segments WHERE video_id=?", (video_id,))}
        nums = [int(m.group(1)) for i in old if (m := re.match(r"segment_(\d+)$", i))]
        next_n = max(nums, default=0) + 1
        c.execute("DELETE FROM segments WHERE video_id=?", (video_id,))
        c.execute("DELETE FROM translations WHERE video_id=? AND lang=?", (video_id, lang))
        used: set[str] = set()
        for i, s in enumerate(items, 1):
            sid = s.get("id")
            if not sid or sid in used or sid not in old:
                sid = seg_id(next_n)  # brand-new segment gets a fresh id
                next_n += 1
            used.add(sid)
            c.execute('INSERT INTO segments (video_id, idx, seg_id, start, "end", original_text) VALUES (?,?,?,?,?,?)',
                      (video_id, i, sid, s["start"], s["end"], s["original_text"]))
            c.execute("INSERT INTO translations (video_id, seg_id, lang, text) VALUES (?,?,?,?)",
                      (video_id, sid, lang, s["translated_text"]))
        for r in c.execute("SELECT DISTINCT seg_id FROM translations WHERE video_id=?", (video_id,)).fetchall():
            if r["seg_id"] not in used:
                c.execute("DELETE FROM translations WHERE video_id=? AND seg_id=?", (video_id, r["seg_id"]))


# ---------- export ----------
def _text(seg: dict, mode: str) -> str:
    if mode == "original":
        return seg["original_text"]
    if mode == "both":
        return f'{seg["translated_text"]}\n{seg["original_text"]}'.strip()
    return seg["translated_text"] or seg["original_text"]


def to_srt(segments: list[dict], mode: str = "translated") -> str:
    blocks = []
    for i, s in enumerate(segments, 1):
        blocks.append(f"{i}\n{srt_time(s['start'])} --> {srt_time(s['end'])}\n{_text(s, mode)}\n")
    return "\n".join(blocks)


def to_vtt(segments: list[dict], mode: str = "translated") -> str:
    blocks = ["WEBVTT\n"]
    for i, s in enumerate(segments, 1):
        blocks.append(f"{i}\n{vtt_time(s['start'])} --> {vtt_time(s['end'])}\n{_text(s, mode)}\n")
    return "\n".join(blocks)


def to_json(segments: list[dict]) -> str:
    return json.dumps(segments, ensure_ascii=False, indent=2)
