from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class VideoOut(BaseModel):
    id: str
    filename: str
    media_type: str = "video"
    size_bytes: int
    duration: Optional[float] = None
    status: str
    stage: str
    progress: float
    message: Optional[str] = None
    error: Optional[str] = None
    eta_seconds: Optional[float] = None
    requested_source: Optional[str] = None
    detected_language: Optional[str] = None
    target_language: Optional[str] = None
    languages: list[str] = Field(default_factory=list)  # languages with stored translations
    segment_count: int = 0
    created_at: str
    updated_at: str


class ProcessRequest(BaseModel):
    source_language: str = "auto"  # "auto" or ISO code
    target_language: str


class TranslateRequest(BaseModel):
    target_language: str


class SegmentOut(BaseModel):
    id: str
    start: float
    end: float
    original_text: str
    translated_text: str
    source_language: str
    target_language: str


class SegmentIn(BaseModel):
    id: Optional[str] = None
    start: float = Field(ge=0)
    end: float = Field(ge=0)
    original_text: str = ""
    translated_text: str = ""


class SubtitlesOut(BaseModel):
    video_id: str
    source_language: str
    target_language: str
    available_languages: list[str]
    segments: list[SegmentOut]


class SaveSubtitlesRequest(BaseModel):
    target_language: str
    segments: list[SegmentIn]
