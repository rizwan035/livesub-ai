from __future__ import annotations

import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.schemas import ProcessRequest, VideoOut
from app.services import pipeline, video_service
from app.utils.errors import AppError
from app.utils.languages import is_supported

router = APIRouter(tags=["processing"])
TERMINAL = {"completed", "failed", "cancelled"}


@router.post("/api/videos/{video_id}/process", response_model=VideoOut)
def process_video(video_id: str, body: ProcessRequest):
    row = video_service.get_video_row(video_id)
    if body.source_language != "auto" and not is_supported(body.source_language):
        raise AppError(f"Unsupported source language '{body.source_language}'", 422)
    if not is_supported(body.target_language):
        raise AppError(f"Unsupported target language '{body.target_language}'", 422)
    if row["status"] in ("queued", "processing"):
        raise AppError("This video is already being processed", 409)
    pipeline.submit(video_id, body.source_language, body.target_language)
    return video_service.get_video_out(video_id)


@router.get("/api/videos/{video_id}/status", response_model=VideoOut)
def get_status(video_id: str):
    return video_service.get_video_out(video_id)


@router.post("/api/videos/{video_id}/cancel", response_model=VideoOut)
def cancel_processing(video_id: str):
    video_service.get_video_row(video_id)
    pipeline.cancel(video_id)
    return video_service.get_video_out(video_id)


@router.websocket("/ws/videos/{video_id}")
async def status_socket(ws: WebSocket, video_id: str):
    """Pushes the status object about once per second until the job reaches a terminal state."""
    await ws.accept()
    try:
        last = None
        while True:
            try:
                out = await asyncio.to_thread(video_service.get_video_out, video_id)
            except AppError as e:
                await ws.send_json({"error": e.message})
                break
            if out != last:
                await ws.send_json(out)
                last = out
            if out["status"] in TERMINAL:
                break
            await asyncio.sleep(1)
    except WebSocketDisconnect:
        return
    await ws.close()
