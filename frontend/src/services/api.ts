import type { Language, Video } from "@/types";

const KEY = "livesub.apiUrl";

export function getApiBase(): string {
  try {
    const v = localStorage.getItem(KEY);
    if (v && v.trim()) return v.trim().replace(/\/$/, "");
  } catch { /* storage unavailable */ }
  return (import.meta.env.VITE_API_URL ?? "http://localhost:8000").replace(/\/$/, "");
}

export function setApiBase(url: string) {
  try {
    if (url.trim()) localStorage.setItem(KEY, url.trim());
    else localStorage.removeItem(KEY);
  } catch { /* ignore */ }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let msg = `Request failed (${res.status})`;
  try {
    const data = await res.json();
    if (typeof data.detail === "string") msg = data.detail;
    else if (Array.isArray(data.detail)) msg = data.detail.map((d: { msg: string }) => d.msg).join("; ");
  } catch { /* non-JSON body */ }
  return new ApiError(msg, res.status);
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${getApiBase()}${path}`, init);
  } catch {
    throw new ApiError(`Cannot reach the backend at ${getApiBase() || window.location.origin}. Is it running?`);
  }
  if (!res.ok) throw await parseError(res);
  return res.json() as Promise<T>;
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export interface LanguagesResponse {
  languages: Language[];
  max_upload_mb: number;
  allowed_extensions: string[];
}
export interface Health {
  status: string;
  ffmpeg: boolean;
  ffprobe: boolean;
  whisper_model: string;
  translation_provider: string;
  max_upload_mb: number;
}

export const api = {
  health: () => request<Health>("/health"),
  languages: () => request<LanguagesResponse>("/api/languages"),
  listVideos: () => request<Video[]>("/api/videos"),
  getVideo: (id: string) => request<Video>(`/api/videos/${id}`),
  deleteVideo: (id: string) => request<{ ok: boolean }>(`/api/videos/${id}`, { method: "DELETE" }),
  process: (id: string, source_language: string, target_language: string) =>
    request<Video>(`/api/videos/${id}/process`, json("POST", { source_language, target_language })),
  status: (id: string) => request<Video>(`/api/videos/${id}/status`),
  cancel: (id: string) => request<Video>(`/api/videos/${id}/cancel`, { method: "POST" }),
  streamUrl: (id: string) => `${getApiBase()}/api/videos/${id}/stream`,
  downloadUrl: (id: string, format: "srt" | "vtt" | "json", lang: string, text = "translated") =>
    `${getApiBase()}/api/videos/${id}/download?format=${format}&lang=${lang}&text=${text}`,
  wsUrl: (id: string) => {
    const base = getApiBase() || window.location.origin;
    return `${base.replace(/^http/, "ws")}/ws/videos/${id}`;
  },
};

/** Upload with real progress events (fetch has no upload progress). */
export function uploadVideo(
  file: File,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Video> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${getApiBase()}/api/videos/upload`);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      let data: any = null;
      try { data = JSON.parse(xhr.responseText); } catch { /* ignore */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as Video);
      else reject(new ApiError(typeof data?.detail === "string" ? data.detail : `Upload failed (${xhr.status})`, xhr.status));
    };
    xhr.onerror = () => reject(new ApiError(`Cannot reach the backend at ${getApiBase() || window.location.origin}. Is it running?`));
    xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
    signal?.addEventListener("abort", () => xhr.abort());
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}
