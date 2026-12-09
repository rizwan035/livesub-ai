import { ArrowLeft, Languages, Loader2, Save } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { SubtitlePlayer } from "@/components/player/SubtitlePlayer";
import { ExportMenu } from "@/components/subtitles/ExportMenu";
import { SubtitleEditor } from "@/components/subtitles/SubtitleEditor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ErrorLine } from "@/components/upload/UploadDropzone";
import { useActiveIndex } from "@/hooks/useCurrentTime";
import { languageName, useLanguages } from "@/hooks/useLanguages";
import { api } from "@/services/api";
import { subtitleService } from "@/services/subtitleService";
import type { Segment, Video } from "@/types";
import { formatDuration } from "@/utils/format";
import { sortSegments } from "@/utils/subtitleFormat";

export default function EditorPage() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const { languages } = useLanguages();

  const [video, setVideo] = useState<Video | null>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [snapshot, setSnapshot] = useState("[]");
  const [editLang, setEditLang] = useState("");          // language whose translations are loaded in the table
  const [view, setView] = useState("");                  // player selection: language code or "original"
  const [available, setAvailable] = useState<string[]>([]);
  const [sourceLang, setSourceLang] = useState("auto");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [newLang, setNewLang] = useState("");
  const [mediaEl, setMediaEl] = useState<HTMLMediaElement | null>(null);
  const previewRaf = useRef(0);

  const dirty = useMemo(() => JSON.stringify(segments) !== snapshot, [segments, snapshot]);
  const activeIndex = useActiveIndex(mediaEl, segments);

  const apply = useCallback((res: { segments: Segment[]; target_language: string; available_languages: string[]; source_language: string }) => {
    setSegments(res.segments);
    setSnapshot(JSON.stringify(res.segments));
    setEditLang(res.target_language);
    setAvailable(res.available_languages);
    setSourceLang(res.source_language);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    (async () => {
      try {
        const v = await api.getVideo(id);
        if (v.status !== "completed") throw new Error("Subtitles for this video are not ready yet.");
        const wanted = params.get("lang");
        const lang = wanted && v.languages.includes(wanted) ? wanted : v.target_language ?? v.languages[0];
        const res = await subtitleService.get(id, lang);
        if (!alive) return;
        setVideo(v);
        apply(res);
        setView(res.target_language);
        setError(null);
      } catch (e) {
        if (alive) setError((e as Error).message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  useEffect(() => () => cancelAnimationFrame(previewRaf.current), []);

  const flash = (msg: string) => { setInfo(msg); window.setTimeout(() => setInfo(null), 3000); };

  const save = async (): Promise<boolean> => {
    if (segments.some((s) => s.end <= s.start)) { setError("Fix the subtitles whose end time is not after their start time."); return false; }
    setSaving(true);
    try {
      const res = await subtitleService.save(id, editLang, sortSegments(segments));
      apply(res);
      setError(null);
      flash("Saved");
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const changeLanguage = async (value: string) => {
    if (value === "original" || value === editLang) { setView(value); return; }
    if (dirty && !window.confirm("You have unsaved changes. Discard them and switch language?")) return;
    try {
      const res = await subtitleService.get(id, value);
      apply(res);
      setView(value);
      setParams({ lang: value }, { replace: true });
      setError(null);
    } catch (e) { setError((e as Error).message); }
  };

  const translateNew = async () => {
    if (!newLang) return;
    if (dirty && !(await save())) return;
    setTranslating(true);
    setError(null);
    try {
      const res = await subtitleService.translate(id, newLang);
      apply(res);
      setView(newLang);
      setNewLang("");
      flash(`Translated to ${languageName(languages, newLang)}`);
    } catch (e) { setError((e as Error).message); }
    finally { setTranslating(false); }
  };

  const preview = (seg: Segment) => {
    if (!mediaEl) return;
    cancelAnimationFrame(previewRaf.current);
    mediaEl.currentTime = seg.start;
    void mediaEl.play();
    const tick = () => {
      if (mediaEl.paused) return;
      if (mediaEl.currentTime >= seg.end) { mediaEl.pause(); return; }
      previewRaf.current = requestAnimationFrame(tick);
    };
    previewRaf.current = requestAnimationFrame(tick);
  };

  const addSegment = () => {
    const t = mediaEl ? Math.round(mediaEl.currentTime * 1000) / 1000 : (segments.at(-1)?.end ?? 0);
    const seg: Segment = {
      id: `new_${Date.now()}`, start: t, end: Math.round((t + 2) * 1000) / 1000,
      original_text: "", translated_text: "", source_language: sourceLang, target_language: editLang,
    };
    setSegments((prev) => sortSegments([...prev, seg]));
  };

  const languageOptions = useMemo(() => [
    ...available.map((c) => ({ value: c, label: languageName(languages, c) })),
    { value: "original", label: `Original (${languageName(languages, sourceLang)})` },
  ], [available, languages, sourceLang]);

  const missing = languages.filter((l) => !available.includes(l.code));

  if (loading) return <div className="grid h-64 place-items-center text-slate-400"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (!video) {
    return (
      <div className="space-y-4">
        <ErrorLine text={error ?? "Project not found."} />
        <Link to="/app/projects" className="text-sm text-brand-purple hover:underline">← Back to projects</Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link to="/app/projects" className="mb-1 inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"><ArrowLeft className="h-3.5 w-3.5" /> Projects</Link>
          <h2 className="truncate font-display text-xl font-semibold text-white" title={video.filename}>{video.filename}</h2>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Badge tone="purple">Spoken: {languageName(languages, sourceLang)}</Badge>
            <Badge>{formatDuration(video.duration)}</Badge>
            <Badge>{segments.length} segments</Badge>
            {dirty && <Badge tone="amber">Unsaved changes</Badge>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          {info && <span className="text-sm text-emerald-300">{info}</span>}
          <Button onClick={() => void save()} disabled={!dirty || saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save changes
          </Button>
        </div>
      </div>

      {error && <ErrorLine text={error} />}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <SubtitlePlayer
          src={api.streamUrl(id)} mediaType={video.media_type ?? "video"} mediaName={video.filename} segments={segments}
          textMode={view === "original" ? "original" : "translated"}
          textLang={view === "original" ? sourceLang : editLang}
          onMediaEl={setMediaEl} languageOptions={languageOptions}
          language={view} onLanguage={(v) => void changeLanguage(v)} />

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Export subtitles</CardTitle></CardHeader>
            <CardContent><ExportMenu segments={segments} fileBase={video.filename} lang={editLang} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Add another language</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {missing.length === 0 ? (
                <p className="text-sm text-slate-400">All supported languages have been generated.</p>
              ) : (
                <>
                  <div>
                    <Label htmlFor="new-lang">Translate to</Label>
                    <Select id="new-lang" value={newLang} onChange={(e) => setNewLang(e.target.value)}>
                      <option value="">Choose a language…</option>
                      {missing.map((l) => <option key={l.code} value={l.code}>{l.name} — {l.native_name}</option>)}
                    </Select>
                  </div>
                  <Button className="w-full" disabled={!newLang || translating} onClick={() => void translateNew()}>
                    {translating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Languages className="h-4 w-4" />} Translate
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <SubtitleEditor
        segments={segments} onChange={setSegments} activeIndex={activeIndex} onPreview={preview} onAdd={addSegment}
        originalLabel={`Original (${languageName(languages, sourceLang)})`}
        translatedLabel={`Translated (${languageName(languages, editLang)})`}
        textLangs={{ original: sourceLang, translated: editLang }} />
    </div>
  );
}
