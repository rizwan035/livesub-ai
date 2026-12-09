import { useEffect, useState } from "react";
import type { Segment } from "@/types";

/**
 * Tracks media.currentTime. Uses native events (seeking, seeked, ratechange, pause, ended, timeupdate)
 * plus a requestAnimationFrame loop while playing, so subtitles switch exactly on time
 * (timeupdate alone only fires ~4x/second).
 */
export function useCurrentTime(el: HTMLMediaElement | null): number {
  const [time, setTime] = useState(0);
  useEffect(() => {
    if (!el) return;
    let raf = 0;
    const sync = () => setTime(el.currentTime);
    const loop = () => { sync(); raf = requestAnimationFrame(loop); };
    const start = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); };
    const stop = () => { cancelAnimationFrame(raf); sync(); };
    const events: [string, () => void][] = [
      ["play", start], ["playing", start], ["pause", stop], ["ended", stop], ["seeking", sync],
      ["seeked", sync], ["ratechange", sync], ["timeupdate", sync], ["loadedmetadata", sync], ["emptied", sync],
    ];
    events.forEach(([e, h]) => el.addEventListener(e, h));
    sync();
    if (!el.paused) start();
    return () => {
      cancelAnimationFrame(raf);
      events.forEach(([e, h]) => el.removeEventListener(e, h));
    };
  }, [el]);
  return time;
}

/** Index of the first segment active at the current time (-1 if none). Re-renders only when it changes. */
export function useActiveIndex(el: HTMLMediaElement | null, segments: Segment[]): number {
  const [idx, setIdx] = useState(-1);
  useEffect(() => {
    if (!el) return;
    let raf = 0;
    const compute = () => {
      const t = el.currentTime;
      setIdx(segments.findIndex((s) => t >= s.start && t < s.end));
    };
    const loop = () => { compute(); raf = requestAnimationFrame(loop); };
    const start = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); };
    const stop = () => { cancelAnimationFrame(raf); compute(); };
    const events: [string, () => void][] = [
      ["play", start], ["playing", start], ["pause", stop], ["ended", stop], ["seeked", compute], ["seeking", compute],
    ];
    events.forEach(([e, h]) => el.addEventListener(e, h));
    compute();
    if (!el.paused) start();
    return () => {
      cancelAnimationFrame(raf);
      events.forEach(([e, h]) => el.removeEventListener(e, h));
    };
  }, [el, segments]);
  return idx;
}
