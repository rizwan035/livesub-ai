import { FileDown } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { Segment } from "@/types";
import { downloadText, toJSON, toSRT, toVTT, type TextMode } from "@/utils/subtitleFormat";

interface Props { segments: Segment[]; fileBase: string; lang: string }

export function ExportMenu({ segments, fileBase, lang }: Props) {
  const [mode, setMode] = useState<TextMode>("translated");
  const base = fileBase.replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "_") || "subtitles";
  const disabled = segments.length === 0;

  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor="export-mode">Text to include (SRT / VTT)</Label>
        <Select id="export-mode" value={mode} onChange={(e) => setMode(e.target.value as TextMode)}>
          <option value="translated">Translated ({lang})</option>
          <option value="original">Original transcript</option>
          <option value="both">Both (translated + original)</option>
        </Select>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Button variant="outline" disabled={disabled} onClick={() => downloadText(`${base}.${lang}.srt`, toSRT(segments, mode), "application/x-subrip")}>
          <FileDown className="h-4 w-4" /> SRT
        </Button>
        <Button variant="outline" disabled={disabled} onClick={() => downloadText(`${base}.${lang}.vtt`, toVTT(segments, mode), "text/vtt")}>
          <FileDown className="h-4 w-4" /> VTT
        </Button>
        <Button variant="outline" disabled={disabled} onClick={() => downloadText(`${base}.${lang}.json`, toJSON(segments), "application/json")}>
          <FileDown className="h-4 w-4" /> JSON
        </Button>
      </div>
      <p className="text-xs text-slate-500">Exports include your latest edits, even unsaved ones.</p>
    </div>
  );
}
