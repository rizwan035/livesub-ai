import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ProjectCard } from "@/components/dashboard/ProjectCard";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorLine } from "@/components/upload/UploadDropzone";
import { useLanguages } from "@/hooks/useLanguages";
import { useProjects } from "@/hooks/useProjects";

export default function ProjectsPage({ mode }: { mode: "projects" | "history" }) {
  const { languages } = useLanguages();
  const { projects, loading, error, remove } = useProjects();
  const [q, setQ] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const list = useMemo(() => {
    const base = mode === "history" ? projects.filter((p) => p.status === "completed") : projects;
    return base.filter((p) => p.filename.toLowerCase().includes(q.toLowerCase()));
  }, [projects, mode, q]);

  const onDelete = async (id: string) => {
    if (!window.confirm("Delete this project and its subtitles? This cannot be undone.")) return;
    try { await remove(id); setActionError(null); } catch (e) { setActionError((e as Error).message); }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-400">
          {mode === "history" ? "Every finished subtitle set, ready to download." : "All your uploaded videos and their subtitles."}
        </p>
        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <Input className="pl-9" placeholder="Search by file name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search projects" />
        </div>
      </div>
      {error && <ErrorLine text={error} />}
      {actionError && <ErrorLine text={actionError} />}
      {loading ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : list.length === 0 ? (
        <div className="glass flex flex-col items-center gap-4 p-12 text-center">
          <p className="text-slate-400">{q ? "No projects match your search." : "Nothing here yet."}</p>
          <Link to="/app" className={buttonVariants()}>Create subtitles</Link>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((v) => (
            <ProjectCard key={v.id} video={v} languages={languages} showDownloads={mode === "history"}
              onDelete={mode === "projects" ? onDelete : undefined} />
          ))}
        </div>
      )}
    </div>
  );
}
