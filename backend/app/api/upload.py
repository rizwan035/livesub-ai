from __future__ import annotations

import logging
import mimetypes
import shutil
from pathlib import Path
from typing import Iterator, Optional

from fastapi import APIRouter, File, Header, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response, StreamingResponse

from app.config import settings
from app.schemas import VideoOut
from app.services import audio_service, video_service
from app.utils.errors import AppError

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/videos", tags=["videos"])
CHUNK = 1024 * 1024


@router.post("/upload", response_model=VideoOut)
async def upload_video(request: Request, file: UploadFile = File(...)):
    cl = request.headers.get("content-length")
    if cl and cl.isdigit() and int(cl) > settings.max_upload_bytes + 1024 * 1024:
        raise AppError(f"File too large. Maximum size is {settings.max_upload_mb} MB.", 413)
    ext = video_service.validate_extension(file.filename or "")
    media_type = video_service.media_type_for_extension(ext)
    video_id = video_service.new_video_id()
    vdir = video_service.video_dir(video_id)
    vdir.mkdir(parents=True, exist_ok=True)
    dest = vdir / f"original{ext}"
    size = 0
    try:
        with open(dest, "wb") as out:
            while chunk := await file.read(CHUNK):
                size += len(chunk)
                if size > settings.max_upload_bytes:
                    raise AppError(f"File too large. Maximum size is {settings.max_upload_mb} MB.", 413)
                out.write(chunk)
        if size == 0:
            raise AppError("The uploaded file is empty", 422)
        duration, has_video, has_audio = await run_in_threadpool(audio_service.inspect_media, dest)
        if media_type == "audio" and not has_audio:
            raise AppError("The uploaded audio file does not contain an audio stream.", 422)
        if media_type == "video" and not has_video:
            raise AppError("The uploaded video file does not contain a video stream.", 422)
    except Exception:
        shutil.rmtree(vdir, ignore_errors=True)
        raise
    video_service.create_video(video_id, file.filename or dest.name, dest, size, duration)
    log.info("Uploaded %s %s (%d bytes) as %s", media_type, file.filename, size, video_id)
    return video_service.get_video_out(video_id)


@router.get("", response_model=list[VideoOut])
def list_videos():
    return video_service.list_videos()


@router.get("/{video_id}", response_model=VideoOut)
def get_video(video_id: str):
    return video_service.get_video_out(video_id)


@router.delete("/{video_id}")
def delete_video(video_id: str):
    video_service.delete_video(video_id)
    return {"ok": True}


def _iter_range(path: Path, start: int, end: int) -> Iterator[bytes]:
    with open(path, "rb") as f:
        f.seek(start)
        remaining = end - start + 1
        while remaining > 0:
            data = f.read(min(CHUNK, remaining))
            if not data:
                break
            remaining -= len(data)
            yield data


@router.get("/{video_id}/stream")
def stream_video(video_id: str, range: Optional[str] = Header(default=None)):
    """Serves the video with HTTP Range support so seeking works in the <video> element."""
    row = video_service.get_video_row(video_id)
    path = video_service.playable_path(row)
    if not path.exists():
        raise AppError("Video file is missing", 404)
    size = path.stat().st_size
    mime = mimetypes.guess_type(path.name)[0] or "video/mp4"
    headers = {"Accept-Ranges": "bytes"}
    if not range or not range.startswith("bytes="):
        headers["Content-Length"] = str(size)
        return StreamingResponse(_iter_range(path, 0, size - 1), media_type=mime, headers=headers)
    try:
        s, _, e = range[6:].split(",")[0].partition("-")
        if s == "":  # suffix range: last N bytes
            start, end = max(0, size - int(e)), size - 1
        else:
            start, end = int(s), int(e) if e else size - 1
    except ValueError:
        return Response(status_code=416, headers={"Content-Range": f"bytes */{size}"})
    end = min(end, size - 1)
    if start > end or start >= size:
        return Response(status_code=416, headers={"Content-Range": f"bytes */{size}"})
    headers.update({"Content-Range": f"bytes {start}-{end}/{size}", "Content-Length": str(end - start + 1)})
    return StreamingResponse(_iter_range(path, start, end), status_code=206, media_type=mime, headers=headers)
