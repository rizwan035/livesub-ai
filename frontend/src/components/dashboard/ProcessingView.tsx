import { motion } from "framer-motion";
import { AlertTriangle, Check, Loader2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { PIPELINE_STAGES, type Language, type Video } from "@/types";
import { formatEta } from "@/utils/format";
import { languageName } from "@/hooks/useLanguages";

interface Props {
  phase: "uploading" | "processing" | "failed";
  uploadPct: number;
  video: Video | null;
  error: string | null;
  connectionError: string | null;
  languages: Language[];
  onCancel: () => void;
  onRetry: () => void;
}

export function ProcessingView({ phase, uploadPct, video, error, connectionError, languages, onCancel, onRetry }: Props) {
  const stageKey = phase === "uploading" ? "uploading"
    : video?.stage && video.stage !== "uploaded" && video.stage !== "completed" ? video.stage : "extracting_audio";
  const activeIdx = Math.max(0, PIPELINE_STAGES.findIndex((s) => s.key === stageKey));
  const percent = phase === "uploading" ? uploadPct * 100 : video?.progress ?? 0;
  const eta = phase === "processing" ? formatEta(video?.eta_seconds) : null;

  if (phase === "failed") {
    return (
      <div className="flex flex-col items-center gap-4 py-8 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-red-500/15"><AlertTriangle className="h-7 w-7 text-red-300" /></span>
        <div>
          <h3 className="font-display text-lg font-semibold text-white">Something went wrong</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-red-300">{error ?? "Processing failed."}</p>
        </div>
        <Button onClick={onRetry}>Try again</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Loader2 className="h-5 w-5 animate-spin text-brand-purple" />
          <div>
            <p className="font-display text-base font-semibold text-white">{PIPELINE_STAGES[activeIdx].label}…</p>
            <p className="text-xs text-slate-400">
              Step {activeIdx + 1} of {PIPELINE_STAGES.length}
              {eta && <> · {eta}</>}
            </p>
          </div>
        </div>
        <p className="font-display text-2xl font-bold text-white tabular-nums">{Math.round(percent)}%</p>
      </div>

      <Progress value={percent} />

      {video?.detected_language && (
        <Badge tone="purple">Detected language: {languageName(languages, video.detected_language)}</Badge>
      )}
      {connectionError && <p className="text-xs text-amber-300">Connection issue: {connectionError} — retrying…</p>}

      <ol className="space-y-2">
        {PIPELINE_STAGES.map((s, i) => {
          const state = i < activeIdx ? "done" : i === activeIdx ? "active" : "todo";
          return (
            <motion.li key={s.key} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
              className={cn("flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors",
                state === "active" && "bg-brand-purple/10 text-white ring-1 ring-brand-purple/30",
                state === "done" && "text-slate-300", state === "todo" && "text-slate-500")}>
              <span className={cn("grid h-6 w-6 place-items-center rounded-full text-xs",
                state === "done" ? "bg-emerald-500/20 text-emerald-300" : state === "active" ? "bg-brand-purple/30 text-white" : "bg-white/5")}>
                {state === "done" ? <Check className="h-3.5 w-3.5" /> : state === "active" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : i + 1}
              </span>
              {s.label}
            </motion.li>
          );
        })}
      </ol>

      <Button variant="destructive" onClick={onCancel}><XCircle className="h-4 w-4" /> Cancel processing</Button>
    </div>
  );
}
