export type Language = { code: string; name: string; native_name: string };

export const AUDIO_EXTENSIONS = [".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus"];
export const VIDEO_EXTENSIONS = [".mp4", ".webm", ".mov", ".mkv"];
export const FALLBACK_MEDIA_EXTENSIONS = [...VIDEO_EXTENSIONS, ...AUDIO_EXTENSIONS];

export const FALLBACK_LANGUAGES: Language[] = [
  { code: "kn", name: "Kannada", native_name: "ಕನ್ನಡ" },
  { code: "ml", name: "Malayalam", native_name: "മലയാളം" },
  { code: "ta", name: "Tamil", native_name: "தமிழ்" },
  { code: "en", name: "English", native_name: "English" },
  { code: "hi", name: "Hindi", native_name: "हिन्दी" },
  { code: "es", name: "Spanish", native_name: "Español" },
  { code: "fr", name: "French", native_name: "Français" },
];

export type JobStatus = "uploaded" | "queued" | "processing" | "completed" | "failed" | "cancelled";
export type Stage =
  | "uploaded" | "extracting_audio" | "recognizing_speech" | "translating"
  | "synchronizing" | "finalizing" | "completed";

export interface Video {
  id: string;
  filename: string;
  media_type?: "audio" | "video";
  size_bytes: number;
  duration: number | null;
  status: JobStatus;
  stage: Stage;
  progress: number;
  message: string | null;
  error: string | null;
  eta_seconds: number | null;
  requested_source: string | null;
  detected_language: string | null;
  target_language: string | null;
  languages: string[];
  segment_count: number;
  created_at: string;
  updated_at: string;
}

export interface Segment {
  id: string;
  start: number;
  end: number;
  original_text: string;
  translated_text: string;
  source_language: string;
  target_language: string;
}

export interface SubtitlesResponse {
  video_id: string;
  source_language: string;
  target_language: string;
  available_languages: string[];
  segments: Segment[];
}

export const PIPELINE_STAGES: { key: string; label: string }[] = [
  { key: "uploading", label: "Uploading media" },
  { key: "extracting_audio", label: "Extracting audio" },
  { key: "recognizing_speech", label: "Recognizing speech" },
  { key: "translating", label: "Translating subtitles" },
  { key: "synchronizing", label: "Synchronizing timestamps" },
  { key: "finalizing", label: "Finalizing subtitles" },
];

export interface SubtitleStyle {
  enabled: boolean;
  fontSize: number; // px at 720p-equivalent player width
  color: string;
  bgOpacity: number; // 0..1
  position: "bottom" | "middle" | "top";
}
