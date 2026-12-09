import { Download, Loader2, Pencil, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { languageName } from "@/hooks/useLanguages";
import { api } from "@/services/api";
import type { Language, Video } from "@/types";
import { formatBytes, formatDuration, timeAgo } from "@/utils/format";

const TONE = { completed: "green", failed: "red", cancelled: "amber", processing: "purple", queued: "purple", uploaded: "neutral" } as const;

interface Props {
  video: Video;
  languages: Language[];
  onDelete?: (id: string) => void;
  showDownloads?: boolean;
}

export function ProjectCard({ video, languages, onDelete, showDownloads }: Props) {
  const busy = video.status === "processing" || video.status === "queued";
  return (
    <div className="glass flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium text-white" title={video.filename}>{video.filename}</p>
          <p className="text-xs text-slate-400">
            {formatBytes(video.size_bytes)} · {formatDuration(video.duration)} · {timeAgo(video.created_at)}
          </p>
        </div>
        <Badge tone={TONE[video.status]}>
          {busy && <Loader2 className="h-3 w-3 animate-spin" />}{video.status}
        </Badge>
      </div>

      {video.languages.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {video.detected_language && <Badge>Spoken: {languageName(languages, video.detected_language)}</Badge>}
          {video.languages.map((l) => <Badge key={l} tone="purple">{languageName(languages, l)}</Badge>)}
        </div>
      )}
      {video.status === "failed" && video.error && <p className="text-xs text-red-300">{video.error}</p>}

      {showDownloads && video.status === "completed" && (
        <div className="space-y-1.5">
          {video.languages.map((l) => (
            <div key={l} className="flex items-center gap-2 text-xs text-slate-400">
              <span className="w-20 shrink-0">{languageName(languages, l)}</span>
              {(["srt", "vtt", "json"] as const).map((f) => (
                <a key={f} href={api.downloadUrl(video.id, f, l)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  <Download className="h-3 w-3" /> {f.toUpperCase()}
                </a>
              ))}
            </div>
          ))}
        </div>
      )}

      <div className="mt-auto flex items-center gap-2 pt-1">
        {video.status === "completed" ? (
          <Link to={`/app/editor/${video.id}`} className={buttonVariants({ size: "sm" })}><Pencil className="h-3.5 w-3.5" /> Open</Link>
        ) : null}
        {onDelete && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => onDelete(video.id)} aria-label="Delete project">
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </Button>
        )}
      </div>
    </div>
  );
}
