import type { Segment, SubtitlesResponse } from "@/types";
import { request } from "./api";

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const subtitleService = {
  get: (videoId: string, lang?: string) =>
    request<SubtitlesResponse>(`/api/videos/${videoId}/subtitles${lang ? `?lang=${lang}` : ""}`),

  translate: (videoId: string, target_language: string) =>
    request<SubtitlesResponse>(`/api/videos/${videoId}/translate`, json("POST", { target_language })),

  save: (videoId: string, target_language: string, segments: Segment[]) =>
    request<SubtitlesResponse>(
      `/api/videos/${videoId}/subtitles`,
      json("PUT", {
        target_language,
        segments: segments.map((s) => ({
          // Client-created segments have temporary ids; the backend assigns real ones.
          id: s.id.startsWith("new_") ? null : s.id,
          start: s.start,
          end: s.end,
          original_text: s.original_text,
          translated_text: s.translated_text,
        })),
      }),
    ),
};
