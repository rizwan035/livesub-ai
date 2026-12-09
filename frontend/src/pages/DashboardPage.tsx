import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LanguageSelectors } from "@/components/dashboard/LanguageSelectors";
import { ProcessingView } from "@/components/dashboard/ProcessingView";
import { ProjectCard } from "@/components/dashboard/ProjectCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorLine, UploadDropzone, validateMediaFile } from "@/components/upload/UploadDropzone";
import { useJobStatus } from "@/hooks/useJobStatus";
import { useLanguages } from "@/hooks/useLanguages";
import { useProjects } from "@/hooks/useProjects";
import { api, uploadVideo } from "@/services/api";
import { useSettingsStore } from "@/store/useSettingsStore";

type Phase = "idle" | "uploading" | "processing" | "failed";

export default function DashboardPage() {
  const nav = useNavigate();
  const { languages, maxUploadMb, allowedExtensions, online } = useLanguages();
  const { defaultSource, defaultTarget } = useSettingsStore();
  const { projects, loading: projectsLoading } = useProjects();

  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [source, setSource] = useState(defaultSource);
  const [target, setTarget] = useState(defaultTarget);
  const [phase, setPhase] = useState<Phase>("idle");
  const [uploadPct, setUploadPct] = useState(0);
  const [videoId, setVideoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const uploadedRef = useRef<{ file: File; id: string } | null>(null);

  const { video, connectionError } = useJobStatus(phase === "processing" ? videoId : null);

  useEffect(() => {
    if (!video || phase !== "processing") return;
    if (video.status === "completed") nav(`/app/editor/${video.id}`);
    else if (video.status === "failed") { setError(video.error ?? "Processing failed."); setPhase("failed"); }
    else if (video.status === "cancelled") { setNotice("Processing cancelled."); setPhase("idle"); }
  }, [video, phase, nav]);

  const select = (f: File) => {
    const err = validateMediaFile(f, allowedExtensions, maxUploadMb);
    setNotice(null);
    if (err) { setFileError(err); setFile(null); return; }
    setFileError(null);
    setFile(f);
  };

  const generate = async () => {
    setNotice(null);
    if (!file) { setFileError("Please choose an audio or video file first."); return; }
    const err = validateMediaFile(file, allowedExtensions, maxUploadMb);
    if (err) { setFileError(err); return; }
    if (!target) { setError("Choose a subtitle language."); return; }
    setError(null); setFileError(null); setUploadPct(0); setPhase("uploading");
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      let id = uploadedRef.current?.file === file ? uploadedRef.current.id : null;
      if (!id) {
        const v = await uploadVideo(file, setUploadPct, ac.signal);
        id = v.id;
        uploadedRef.current = { file, id };
      }
      setUploadPct(1);
      setVideoId(id);
      await api.process(id, source, target);
      setPhase("processing");
    } catch (e) {
      if ((e as Error).name === "AbortError") { setPhase("idle"); setNotice("Upload cancelled."); return; }
      setError((e as Error).message);
      setPhase("failed");
    }
  };

  const cancel = async () => {
    if (phase === "uploading") { abortRef.current?.abort(); return; }
    if (videoId) {
      try { await api.cancel(videoId); } catch (e) { setError((e as Error).message); }
    }
  };

  const busy = phase === "uploading" || phase === "processing";
  const recent = projects.slice(0, 3);

  return (
    <div className="space-y-8">
      {!online && (
        <ErrorLine text="Can't reach the backend. Start it with `uvicorn app.main:app --reload` or set the API URL in Settings." />
      )}

      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <Card className="overflow-hidden">
          <CardHeader className="pb-1">
            <CardTitle className="flex items-center gap-2 text-xl">
              <Sparkles className="h-5 w-5 text-brand-purple" /> {busy || phase === "failed" ? "Generating subtitles" : "Upload Media"}
            </CardTitle>
            <CardDescription>
              {busy ? "Sit tight — this runs real speech recognition and translation on the server."
                : "Upload audio or video, choose a language, and we'll do the rest."}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            <AnimatePresence mode="wait">
              {phase === "idle" ? (
                <motion.div key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-6">
                  <UploadDropzone file={file} onSelect={select} onRemove={() => { setFile(null); setFileError(null); }}
                    error={fileError} allowedExtensions={allowedExtensions} maxMb={maxUploadMb} />
                  <LanguageSelectors languages={languages} source={source} target={target} onSource={setSource} onTarget={setTarget} />
                  {notice && <p className="text-sm text-amber-300">{notice}</p>}
                  {error && <ErrorLine text={error} />}
                  <Button size="lg" className="w-full" onClick={generate} disabled={!file}>
                    Generate Subtitles <ArrowRight className="h-4 w-4" />
                  </Button>
                </motion.div>
              ) : (
                <motion.div key="proc" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <ProcessingView phase={phase} uploadPct={uploadPct} video={video} error={error}
                    connectionError={connectionError} languages={languages} onCancel={cancel}
                    onRetry={() => { setPhase("idle"); setError(null); }} />
                </motion.div>
              )}
            </AnimatePresence>
          </CardContent>
        </Card>
      </motion.div>

      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-white">Recent projects</h2>
          <Link to="/app/projects" className="text-sm text-brand-purple hover:underline">View all</Link>
        </div>
        {projectsLoading ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : recent.length === 0 ? (
          <div className="glass p-8 text-center text-sm text-slate-400">No projects yet. Upload your first video above.</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {recent.map((v) => <ProjectCard key={v.id} video={v} languages={languages} />)}
          </div>
        )}
      </section>
    </div>
  );
}
