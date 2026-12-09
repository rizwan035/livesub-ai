from __future__ import annotations

import re
from typing import Optional

from fastapi import APIRouter, Query
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response

from app.schemas import SaveSubtitlesRequest, SubtitlesOut, TranslateRequest
from app.services import subtitle_service as ss
from app.services import translation_service, video_service
from app.utils.errors import AppError
from app.utils.languages import is_supported

router = APIRouter(prefix="/api/videos", tags=["subtitles"])


def _require_ready(video_id: str) -> dict:
    row = video_service.get_video_row(video_id)
    if row["status"] != "completed":
        raise AppError("Subtitles are not ready yet", 409)
    return row


def _build(video_id: str, row: dict, lang: str) -> dict:
    out = video_service.video_to_out(row)
    if lang not in out["languages"]:
        raise AppError(f"No '{lang}' subtitles yet. Call POST /translate first.", 404)
    src = row["detected_language"] or row["requested_source"] or "auto"
    return {
        "video_id": video_id, "source_language": src, "target_language": lang,
        "available_languages": out["languages"], "segments": ss.load_segments(video_id, lang, src),
    }


@router.get("/{video_id}/subtitles", response_model=SubtitlesOut)
def get_subtitles(video_id: str, lang: Optional[str] = Query(default=None)):
    row = _require_ready(video_id)
    return _build(video_id, row, lang or row["target_language"])


@router.put("/{video_id}/subtitles", response_model=SubtitlesOut)
def save_subtitles(video_id: str, body: SaveSubtitlesRequest):
    row = _require_ready(video_id)
    if not is_supported(body.target_language):
        raise AppError("Unsupported language", 422)
    items = []
    for s in body.segments:
        if s.end <= s.start:
            raise AppError("Every subtitle must end after it starts", 422)
        items.append({"id": s.id, "start": round(s.start, 3), "end": round(s.end, 3),
                      "original_text": s.original_text.strip(), "translated_text": s.translated_text.strip()})
    ss.replace_edited(video_id, body.target_language, items)
    return _build(video_id, row, body.target_language)


@router.post("/{video_id}/translate", response_model=SubtitlesOut)
async def translate(video_id: str, body: TranslateRequest):
    row = _require_ready(video_id)
    lang = body.target_language
    if not is_supported(lang):
        raise AppError(f"Unsupported target language '{lang}'", 422)
    originals = ss.load_original(video_id)
    src = row["detected_language"] or row["requested_source"]
    src = None if src in (None, "auto") else src
    texts = await run_in_threadpool(
        translation_service.translate_texts, [o["original_text"] for o in originals], src, lang)
    ss.save_translation(video_id, lang, {o["id"]: t for o, t in zip(originals, texts)})
    return _build(video_id, row, lang)


@router.get("/{video_id}/download")
def download(video_id: str, format: str = Query("srt", pattern="^(srt|vtt|json)$"),
             lang: Optional[str] = None, text: str = Query("translated", pattern="^(translated|original|both)$")):
    row = _require_ready(video_id)
    lang = lang or row["target_language"]
    data = _build(video_id, row, lang)
    segs = data["segments"]
    if format == "srt":
        body, mime = ss.to_srt(segs, text), "application/x-subrip"
    elif format == "vtt":
        body, mime = ss.to_vtt(segs, text), "text/vtt"
    else:
        body, mime = ss.to_json(segs), "application/json"
    stem = re.sub(r"[^A-Za-z0-9_-]+", "_", row["filename"].rsplit(".", 1)[0]).strip("_") or "subtitles"
    return Response(body.encode("utf-8"), media_type=f"{mime}; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{stem}.{lang}.{format}"'})
