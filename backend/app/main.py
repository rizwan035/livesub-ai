from __future__ import annotations

import asyncio
import logging
import shutil
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import live, processing, subtitles, upload
from app.config import settings
from app.models.db import init_db
from app.services import video_service
from app.utils.errors import AppError
from app.utils.languages import ALLOWED_EXTENSIONS, SUPPORTED_LANGUAGES
from app.utils.logging import setup_logging

setup_logging()
log = logging.getLogger("livesub")


async def _periodic_cleanup() -> None:
    while True:
        await asyncio.sleep(3600)
        try:
            await asyncio.to_thread(video_service.cleanup_storage)
        except Exception:  # noqa: BLE001
            log.exception("Periodic cleanup failed")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    video_service.cleanup_storage()
    task = asyncio.create_task(_periodic_cleanup())
    log.info("LiveSub AI backend ready (whisper=%s, translation=%s)", settings.whisper_model, settings.translation_provider)
    yield
    task.cancel()


app = FastAPI(title="LiveSub AI", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=True,
    allow_methods=["*"], allow_headers=["*"], expose_headers=["Content-Disposition", "Content-Range"],
)


@app.exception_handler(AppError)
async def app_error_handler(_: Request, exc: AppError):
    return JSONResponse({"detail": exc.message}, status_code=exc.status_code)


@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, exc: RequestValidationError):
    msg = "; ".join(f"{'.'.join(str(p) for p in e['loc'][1:])}: {e['msg']}" for e in exc.errors())
    return JSONResponse({"detail": f"Invalid request: {msg}"}, status_code=422)


@app.exception_handler(Exception)
async def unhandled(_: Request, exc: Exception):
    log.exception("Unhandled error")
    return JSONResponse({"detail": "Internal server error"}, status_code=500)


app.include_router(upload.router)
app.include_router(processing.router)
app.include_router(subtitles.router)
app.include_router(live.router)


@app.get("/api/languages")
def languages():
    return {
        "languages": SUPPORTED_LANGUAGES,
        "max_upload_mb": settings.max_upload_mb,
        "allowed_extensions": sorted(ALLOWED_EXTENSIONS),
    }


@app.get("/health")
def health():
    return {
        "status": "ok",
        "ffmpeg": shutil.which(settings.ffmpeg_bin) is not None,
        "ffprobe": shutil.which(settings.ffprobe_bin) is not None,
        "whisper_model": settings.whisper_model,
        "translation_provider": settings.translation_provider,
        "max_upload_mb": settings.max_upload_mb,
    }
