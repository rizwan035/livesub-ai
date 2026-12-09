import {
  Captions, CaptionsOff, Maximize, Minimize, Music2, Pause, Play, RotateCcw, SlidersHorizontal, Volume2, VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { SubtitleStylePanel } from "@/components/player/SubtitleStylePanel";
import { Select } from "@/components/ui/select";
import { useCurrentTime } from "@/hooks/useCurrentTime";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/store/useSettingsStore";
import type { Segment } from "@/types";
import { formatDuration } from "@/utils/format";
import { findActive, type TextMode } from "@/utils/subtitleFormat";

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

interface Props {
  src: string;
  mediaType: "audio" | "video";
  mediaName: string;
  segments: Segment[];
  textMode: Exclude<TextMode, "both">;
  textLang: string;
  onMediaEl: (el: HTMLMediaElement | null) => void;
  languageOptions: { value: string; label: string }[];
  language: string;
  onLanguage: (v: string) => void;
}

export function SubtitlePlayer({ src, mediaType, mediaName, segments, textMode, textLang, onMediaEl, languageOptions, language, onLanguage }: Props) {
  const { subtitle, setSubtitle } = useSettingsStore();
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [el, setEl] = useState<HTMLMediaElement | null>(null);
  const time = useCurrentTime(el);

  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [showStyle, setShowStyle] = useState(false);
  const [failed, setFailed] = useState(false);
  const [scale, setScale] = useState(1);

  const attach = useCallback((node: HTMLMediaElement | null) => { setEl(node); onMediaEl(node); }, [onMediaEl]);

  useEffect(() => {
    if (!el) return;
    const sync = () => {
      setPlaying(!el.paused && !el.ended);
      setDuration(Number.isFinite(el.duration) ? el.duration : 0);
      setVolume(el.volume);
      setMuted(el.muted);
      setRate(el.playbackRate);
    };
    const evs = ["play", "pause", "ended", "volumechange", "ratechange", "durationchange", "loadedmetadata"];
    evs.forEach((e) => el.addEventListener(e, sync));
    sync();
    return () => evs.forEach((e) => el.removeEventListener(e, sync));
  }, [el]);

  useEffect(() => { setFailed(false); }, [src]);

  useEffect(() => {
    const onFs = () => setFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Scale subtitle font with the player size so fullscreen stays readable.
  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const ro = new ResizeObserver(() => setScale(Math.min(2.6, Math.max(0.6, node.clientWidth / 720))));
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const toggle = () => { if (!el) return; if (el.paused || el.ended) void el.play(); else el.pause(); };
  const restart = () => { if (!el) return; el.currentTime = 0; void el.play(); };
  const seek = (v: number) => { if (el) el.currentTime = v; };
  const toggleFs = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void containerRef.current?.requestFullscreen?.();
  };

  const onKey = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName)) return;
    if (e.key === " ") { e.preventDefault(); toggle(); }
    else if (e.key === "ArrowRight") seek(Math.min(duration, (el?.currentTime ?? 0) + 5));
    else if (e.key === "ArrowLeft") seek(Math.max(0, (el?.currentTime ?? 0) - 5));
    else if (e.key.toLowerCase() === "f") toggleFs();
    else if (e.key.toLowerCase() === "c") setSubtitle({ enabled: !subtitle.enabled });
  };

  const active = subtitle.enabled ? findActive(segments, time).slice(0, 2) : [];
  const lines = active
    .map((s) => (textMode === "original" ? s.original_text : s.translated_text || s.original_text))
    .filter(Boolean);

  const posClass = subtitle.position === "bottom" ? "bottom-[5%]" : subtitle.position === "top" ? "top-[5%]" : "top-1/2 -translate-y-1/2";

  return (
    <div ref={containerRef} tabIndex={0} onKeyDown={onKey}
      className={cn("flex flex-col overflow-hidden bg-black outline-none", fullscreen ? "h-screen w-screen" : "rounded-2xl border border-white/10")}>
      <div ref={stageRef} className={cn("relative bg-black", fullscreen ? "min-h-0 flex-1" : "aspect-video")}>
        {mediaType === "audio" ? (
          <>
            <audio ref={attach} src={src} preload="metadata" onError={() => setFailed(true)} className="hidden" />
            <div aria-hidden="true" className="absolute inset-0 grid place-items-center text-center text-slate-400">
              <div><Music2 className="mx-auto mb-3 h-12 w-12 text-brand-purple" /><p className="max-w-md truncate px-4 font-medium text-slate-200">{mediaName}</p><p className="mt-1 text-sm">Audio project</p></div>
            </div>
          </>
        ) : (
          <video ref={attach} src={src} playsInline preload="metadata" onClick={toggle} onError={() => setFailed(true)}
            className="h-full w-full cursor-pointer object-contain" />
        )}
        {failed && (
          <div className="absolute inset-0 grid place-items-center bg-black/80 p-6 text-center text-sm text-slate-300">
            This {mediaType} can't be played in your browser (unsupported codec). Subtitles can still be edited and exported.
          </div>
        )}
        {lines.length > 0 && (
          <div className={cn("pointer-events-none absolute inset-x-0 flex justify-center px-[5%]", posClass)} aria-live="off">
            <div className={cn("max-w-full whitespace-pre-line rounded-md px-3 py-1 text-center font-medium leading-snug", `lang-${textLang}`)}
              style={{
                fontSize: subtitle.fontSize * scale, color: subtitle.color,
                background: `rgba(0,0,0,${subtitle.bgOpacity})`,
                textShadow: subtitle.bgOpacity < 0.3 ? "0 1px 3px rgba(0,0,0,.9), 0 0 6px rgba(0,0,0,.7)" : undefined,
              }}>
              {lines.join("\n")}
            </div>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="relative space-y-2 bg-ink-900/95 px-3 pb-3 pt-2">
        <div className="flex items-center gap-3">
          <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-300">{formatDuration(time)}</span>
          <input type="range" min={0} max={duration || 0} step={0.01} value={Math.min(time, duration || 0)}
            onChange={(e) => seek(Number(e.target.value))} className="h-1 flex-1" aria-label="Seek" />
          <span className="w-12 font-mono text-xs tabular-nums text-slate-400">{formatDuration(duration)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <IconBtn label={playing ? "Pause" : "Play"} onClick={toggle}>{playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}</IconBtn>
          <IconBtn label="Restart" onClick={restart}><RotateCcw className="h-4 w-4" /></IconBtn>
          <div className="flex items-center gap-1.5">
            <IconBtn label={muted ? "Unmute" : "Mute"} onClick={() => { if (el) el.muted = !el.muted; }}>
              {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </IconBtn>
            <input type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} className="w-20" aria-label="Volume"
              onChange={(e) => { if (el) { el.volume = Number(e.target.value); el.muted = false; } }} />
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Select value={String(rate)} onChange={(e) => { if (el) el.playbackRate = Number(e.target.value); }}
              className="h-8 w-[84px] text-xs" aria-label="Playback speed">
              {RATES.map((r) => <option key={r} value={r}>{r}×</option>)}
            </Select>
            <Select value={language} onChange={(e) => onLanguage(e.target.value)} className="h-8 w-[150px] text-xs" aria-label="Subtitle language">
              {languageOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
            <IconBtn label={subtitle.enabled ? "Hide subtitles" : "Show subtitles"} active={subtitle.enabled}
              onClick={() => setSubtitle({ enabled: !subtitle.enabled })}>
              {subtitle.enabled ? <Captions className="h-5 w-5" /> : <CaptionsOff className="h-5 w-5" />}
            </IconBtn>
            <IconBtn label="Subtitle style" active={showStyle} onClick={() => setShowStyle((s) => !s)}><SlidersHorizontal className="h-4 w-4" /></IconBtn>
            <IconBtn label="Fullscreen" onClick={toggleFs}>{fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}</IconBtn>
          </div>
        </div>
        {showStyle && (
          <div className="absolute bottom-full right-3 z-10 mb-2 w-64 rounded-2xl border border-white/10 bg-ink-800/95 p-4 shadow-2xl backdrop-blur-xl">
            <SubtitleStylePanel />
          </div>
        )}
      </div>
    </div>
  );
}

function IconBtn({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick}
      className={cn("grid h-8 w-8 place-items-center rounded-lg transition", active ? "bg-brand-purple/25 text-white" : "text-slate-300 hover:bg-white/10 hover:text-white")}>
      {children}
    </button>
  );
}
