import type { Segment } from "@/types";

export type TextMode = "translated" | "original" | "both";

function split(seconds: number) {
  const total = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(total / 3_600_000);
  const m = Math.floor((total % 3_600_000) / 60_000);
  const s = Math.floor((total % 60_000) / 1000);
  const ms = total % 1000;
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return { h: p(h), m: p(m), s: p(s), ms: p(ms, 3) };
}

export const srtTime = (t: number) => { const x = split(t); return `${x.h}:${x.m}:${x.s},${x.ms}`; };
export const vttTime = (t: number) => { const x = split(t); return `${x.h}:${x.m}:${x.s}.${x.ms}`; };

/** Parse "hh:mm:ss.mmm", "mm:ss.mmm", "ss.mmm" or plain seconds. Returns null when invalid. */
export function parseTime(input: string): number | null {
  const parts = input.trim().replace(",", ".").split(":");
  if (parts.length > 3 || parts.some((p) => p === "" || !/^\d+(\.\d+)?$/.test(p))) return null;
  const nums = parts.map(Number);
  return nums.reduce((acc, n) => acc * 60 + n, 0);
}

export function textFor(seg: Segment, mode: TextMode): string {
  if (mode === "original") return seg.original_text;
  if (mode === "both") return `${seg.translated_text}\n${seg.original_text}`.trim();
  return seg.translated_text || seg.original_text;
}

export function toSRT(segments: Segment[], mode: TextMode = "translated"): string {
  return segments
    .map((s, i) => `${i + 1}\n${srtTime(s.start)} --> ${srtTime(s.end)}\n${textFor(s, mode)}\n`)
    .join("\n");
}

export function toVTT(segments: Segment[], mode: TextMode = "translated"): string {
  const body = segments
    .map((s, i) => `${i + 1}\n${vttTime(s.start)} --> ${vttTime(s.end)}\n${textFor(s, mode)}\n`)
    .join("\n");
  return `WEBVTT\n\n${body}`;
}

export function toJSON(segments: Segment[]): string {
  return JSON.stringify(segments, null, 2);
}

export function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Segments whose [start, end) contains t. */
export function findActive(segments: Segment[], t: number): Segment[] {
  return segments.filter((s) => t >= s.start && t < s.end);
}

export function sortSegments(segments: Segment[]): Segment[] {
  return [...segments].sort((a, b) => a.start - b.start || a.end - b.end);
}
