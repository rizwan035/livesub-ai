import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/store/useSettingsStore";

const SWATCHES = ["#ffffff", "#fde047", "#67e8f9", "#86efac", "#f9a8d4"];
const POSITIONS = ["top", "middle", "bottom"] as const;

export function SubtitleStylePanel({ className }: { className?: string }) {
  const { subtitle, setSubtitle, resetSubtitle } = useSettingsStore();
  return (
    <div className={cn("space-y-4 text-sm", className)}>
      <div>
        <Label>Font size · {subtitle.fontSize}px</Label>
        <input type="range" min={14} max={48} value={subtitle.fontSize} className="w-full"
          onChange={(e) => setSubtitle({ fontSize: Number(e.target.value) })} aria-label="Subtitle font size" />
      </div>
      <div>
        <Label>Color</Label>
        <div className="flex items-center gap-2">
          {SWATCHES.map((c) => (
            <button key={c} aria-label={`Color ${c}`} onClick={() => setSubtitle({ color: c })}
              className={cn("h-6 w-6 rounded-full border-2", subtitle.color === c ? "border-brand-purple" : "border-white/20")}
              style={{ background: c }} />
          ))}
          <input type="color" value={subtitle.color} onChange={(e) => setSubtitle({ color: e.target.value })}
            className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent" aria-label="Custom subtitle color" />
        </div>
      </div>
      <div>
        <Label>Background opacity · {Math.round(subtitle.bgOpacity * 100)}%</Label>
        <input type="range" min={0} max={1} step={0.05} value={subtitle.bgOpacity} className="w-full"
          onChange={(e) => setSubtitle({ bgOpacity: Number(e.target.value) })} aria-label="Subtitle background opacity" />
      </div>
      <div>
        <Label>Position</Label>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/5 p-1">
          {POSITIONS.map((p) => (
            <button key={p} onClick={() => setSubtitle({ position: p })}
              className={cn("rounded-lg py-1.5 text-xs font-medium capitalize transition",
                subtitle.position === p ? "bg-gradient-to-r from-brand-purple to-brand-blue text-white" : "text-slate-300 hover:bg-white/10")}>
              {p}
            </button>
          ))}
        </div>
      </div>
      <Button variant="ghost" size="sm" onClick={resetSubtitle}><RotateCcw className="h-3.5 w-3.5" /> Reset to defaults</Button>
    </div>
  );
}
