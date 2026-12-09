import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { SubtitleStylePanel } from "@/components/player/SubtitleStylePanel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useLanguages } from "@/hooks/useLanguages";
import { api, getApiBase, setApiBase, type Health } from "@/services/api";
import { useSettingsStore } from "@/store/useSettingsStore";

export default function SettingsPage() {
  const { languages } = useLanguages();
  const { defaultSource, defaultTarget, setDefaultSource, setDefaultTarget, subtitle } = useSettingsStore();
  const [apiUrl, setApiUrl] = useState(getApiBase());
  const [urlError, setUrlError] = useState<string | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [saved, setSaved] = useState(false);

  const check = async () => {
    setChecking(true);
    try { setHealth(await api.health()); setHealthError(null); }
    catch (e) { setHealth(null); setHealthError((e as Error).message); }
    finally { setChecking(false); }
  };
  useEffect(() => { void check(); }, []);

  const saveUrl = () => {
    const v = apiUrl.trim();
    if (v && !/^https?:\/\/[^\s]+$/i.test(v)) { setUrlError("Enter a full URL such as http://localhost:8000"); return; }
    setUrlError(null);
    setApiBase(v);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    void check();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Backend connection</CardTitle>
          <CardDescription>Where the FastAPI server is running.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="api-url">API URL</Label>
            <Input id="api-url" value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} placeholder="http://localhost:8000" />
            {urlError && <p className="mt-1 text-xs text-red-300">{urlError}</p>}
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={saveUrl}>{saved ? "Saved ✓" : "Save & test"}</Button>
            <Button variant="outline" onClick={() => void check()} disabled={checking}>
              {checking && <Loader2 className="h-4 w-4 animate-spin" />} Test connection
            </Button>
          </div>
          {healthError && <p className="flex items-start gap-2 text-sm text-red-300"><XCircle className="mt-0.5 h-4 w-4 shrink-0" /> {healthError}</p>}
          {health && (
            <ul className="space-y-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm text-slate-300">
              <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-400" /> Backend online</li>
              <li className="flex items-center gap-2">{health.ffmpeg ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <XCircle className="h-4 w-4 text-red-400" />} FFmpeg {health.ffmpeg ? "found" : "not found"}</li>
              <li>Whisper model: <span className="font-mono text-white">{health.whisper_model}</span></li>
              <li>Translation provider: <span className="font-mono text-white">{health.translation_provider}</span></li>
              <li>Max upload: {health.max_upload_mb} MB</li>
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Default languages</CardTitle>
          <CardDescription>Pre-selected on the dashboard.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="def-src">Original language</Label>
            <Select id="def-src" value={defaultSource} onChange={(e) => setDefaultSource(e.target.value)}>
              <option value="auto">Auto Detect</option>
              {languages.map((l) => <option key={l.code} value={l.code}>{l.name} ({l.code})</option>)}
            </Select>
          </div>
          <div>
            <Label htmlFor="def-tgt">Subtitle language</Label>
            <Select id="def-tgt" value={defaultTarget} onChange={(e) => setDefaultTarget(e.target.value)}>
              {languages.map((l) => <option key={l.code} value={l.code}>{l.name} ({l.code})</option>)}
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Subtitle appearance</CardTitle>
          <CardDescription>Applies to every video player. Saved in this browser.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          <SubtitleStylePanel />
          <div className="relative grid min-h-48 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-ink-700 to-ink-900 p-4">
            <div className={`absolute inset-x-4 flex justify-center ${subtitle.position === "bottom" ? "bottom-4" : subtitle.position === "top" ? "top-4" : "top-1/2 -translate-y-1/2"}`}>
              <span className="rounded-md px-3 py-1 text-center font-medium"
                style={{ fontSize: subtitle.fontSize, color: subtitle.color, background: `rgba(0,0,0,${subtitle.bgOpacity})` }}>
                Sample subtitle text
              </span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
