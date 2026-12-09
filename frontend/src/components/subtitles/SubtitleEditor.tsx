import { AlertCircle, Play, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Segment } from "@/types";
import { parseTime, sortSegments, vttTime } from "@/utils/subtitleFormat";

function TimeInput({ value, onCommit, invalid, label }: { value: number; onCommit: (v: number) => void; invalid?: boolean; label: string }) {
  const [draft, setDraft] = useState(vttTime(value));
  const [bad, setBad] = useState(false);
  useEffect(() => { setDraft(vttTime(value)); setBad(false); }, [value]);
  const commit = () => {
    const t = parseTime(draft);
    if (t === null) { setBad(true); return; }
    setBad(false);
    if (Math.abs(t - value) > 0.0004) onCommit(t);
    else setDraft(vttTime(value));
  };
  return (
    <input value={draft} aria-label={label} spellCheck={false}
      onChange={(e) => { setDraft(e.target.value); setBad(false); }}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setDraft(vttTime(value)); setBad(false); } }}
      className={cn("field h-9 px-2 font-mono text-xs", (bad || invalid) && "border-red-500/60 ring-1 ring-red-500/30")} />
  );
}

interface Props {
  segments: Segment[];
  onChange: (segments: Segment[]) => void;
  activeIndex: number;
  onPreview: (seg: Segment) => void;
  onAdd: () => void;
  originalLabel: string;
  translatedLabel: string;
  textLangs: { original: string; translated: string };
}

export function SubtitleEditor({ segments, onChange, activeIndex, onPreview, onAdd, originalLabel, translatedLabel, textLangs }: Props) {
  const patch = (id: string, p: Partial<Segment>, resort = false) => {
    const next = segments.map((s) => (s.id === id ? { ...s, ...p } : s));
    onChange(resort ? sortSegments(next) : next);
  };
  const cols = "md:grid-cols-[2.5rem_8.5rem_8.5rem_1fr_1fr_5.5rem]";

  return (
    <div className="glass overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
        <div>
          <h3 className="font-display text-base font-semibold text-white">Subtitle editor</h3>
          <p className="text-xs text-slate-400">{segments.length} segments · edits appear on the video instantly</p>
        </div>
        <Button size="sm" onClick={onAdd}><Plus className="h-4 w-4" /> Add subtitle</Button>
      </div>

      <div className={cn("hidden gap-3 border-b border-white/10 px-5 py-2 text-xs font-medium uppercase tracking-wide text-slate-500 md:grid", cols)}>
        <span>#</span><span>Start</span><span>End</span><span>{originalLabel}</span><span>{translatedLabel}</span><span className="text-right">Actions</span>
      </div>

      <div className="max-h-[560px] overflow-y-auto">
        {segments.length === 0 && <p className="p-10 text-center text-sm text-slate-500">No subtitles. Use “Add subtitle” to create one at the current video time.</p>}
        {segments.map((s, i) => {
          const invalid = s.end <= s.start;
          return (
            <div key={s.id} className={cn("grid gap-3 border-b border-white/5 px-5 py-3 transition-colors", cols,
              i === activeIndex && "bg-brand-purple/10 ring-1 ring-inset ring-brand-purple/30")}>
              <span className="hidden pt-2 text-xs text-slate-500 md:block">{i + 1}</span>
              <div className="grid grid-cols-2 gap-2 md:contents">
                <TimeInput label={`Start time of subtitle ${i + 1}`} value={s.start} invalid={invalid} onCommit={(v) => patch(s.id, { start: v }, true)} />
                <TimeInput label={`End time of subtitle ${i + 1}`} value={s.end} invalid={invalid} onCommit={(v) => patch(s.id, { end: v }, true)} />
              </div>
              <textarea rows={2} value={s.original_text} aria-label={`Original text of subtitle ${i + 1}`}
                onChange={(e) => patch(s.id, { original_text: e.target.value })}
                className={cn("field h-auto resize-y py-2 leading-snug", `lang-${textLangs.original}`)} />
              <textarea rows={2} value={s.translated_text} aria-label={`Translated text of subtitle ${i + 1}`}
                onChange={(e) => patch(s.id, { translated_text: e.target.value })}
                className={cn("field h-auto resize-y py-2 leading-snug", `lang-${textLangs.translated}`)} />
              <div className="flex items-start justify-end gap-1">
                <Button variant="ghost" size="icon" aria-label={`Preview subtitle ${i + 1}`} title="Preview on video" onClick={() => onPreview(s)}><Play className="h-4 w-4" /></Button>
                <Button variant="ghost" size="icon" aria-label={`Delete subtitle ${i + 1}`} title="Delete" className="hover:text-red-300"
                  onClick={() => onChange(segments.filter((x) => x.id !== s.id))}><Trash2 className="h-4 w-4" /></Button>
              </div>
              {invalid && (
                <p className="col-span-full flex items-center gap-1.5 text-xs text-red-300"><AlertCircle className="h-3.5 w-3.5" /> End time must be after the start time.</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
