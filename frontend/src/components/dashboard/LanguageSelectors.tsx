import { ArrowRight } from "lucide-react";
import { Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { Language } from "@/types";

interface Props {
  languages: Language[];
  source: string;
  target: string;
  onSource: (v: string) => void;
  onTarget: (v: string) => void;
  disabled?: boolean;
}

export function LanguageSelectors({ languages, source, target, onSource, onTarget, disabled }: Props) {
  return (
    <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
      <div>
        <Label htmlFor="src-lang">Original language</Label>
        <Select id="src-lang" value={source} onChange={(e) => onSource(e.target.value)} disabled={disabled}>
          <option value="auto">✨ Auto Detect</option>
          {languages.map((l) => <option key={l.code} value={l.code}>{l.name} — {l.native_name} ({l.code})</option>)}
        </Select>
      </div>
      <ArrowRight className="mb-3 hidden h-5 w-5 text-slate-500 sm:block" />
      <div>
        <Label htmlFor="tgt-lang">Subtitle language</Label>
        <Select id="tgt-lang" value={target} onChange={(e) => onTarget(e.target.value)} disabled={disabled}>
          {languages.map((l) => <option key={l.code} value={l.code}>{l.name} — {l.native_name} ({l.code})</option>)}
        </Select>
      </div>
    </div>
  );
}
