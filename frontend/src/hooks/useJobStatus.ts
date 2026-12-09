import { useEffect, useState } from "react";
import { api } from "@/services/api";
import type { Video } from "@/types";

const TERMINAL = ["completed", "failed", "cancelled"];

/**
 * Live job status. Tries a WebSocket first; if it cannot connect (proxy, firewall) or drops
 * before the job ends, falls back to polling /status every 1.5 s.
 */
export function useJobStatus(videoId: string | null): { video: Video | null; connectionError: string | null } {
  const [video, setVideo] = useState<Video | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  useEffect(() => {
    if (!videoId) { setVideo(null); return; }
    let closed = false;
    let ws: WebSocket | null = null;
    let timer: number | undefined;
    let done = false;

    const apply = (v: Video) => {
      if (closed) return;
      setVideo(v);
      setConnectionError(null);
      if (TERMINAL.includes(v.status)) done = true;
    };
    const poll = async () => {
      if (closed || done) return;
      try { apply(await api.status(videoId)); }
      catch (e) { if (!closed) setConnectionError((e as Error).message); }
      if (!closed && !done) timer = window.setTimeout(poll, 1500);
    };

    try {
      ws = new WebSocket(api.wsUrl(videoId));
      ws.onmessage = (ev) => {
        const data = JSON.parse(ev.data);
        if (data.error) { setConnectionError(data.error); return; }
        apply(data as Video);
      };
      ws.onclose = () => { if (!closed && !done) poll(); };
      ws.onerror = () => { ws?.close(); };
    } catch {
      poll();
    }
    return () => {
      closed = true;
      ws?.close();
      if (timer) clearTimeout(timer);
    };
  }, [videoId]);

  return { video, connectionError };
}
