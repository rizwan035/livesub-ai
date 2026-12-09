import { motion } from "framer-motion";
import { AlertCircle, FileVideo, Music2, Trash2, UploadCloud } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AUDIO_EXTENSIONS } from "@/types";
import { formatBytes, formatDuration } from "@/utils/format";

function isAudioFile(file: File): boolean {
  const ext = "." + (file.name.split(".").pop() ?? "").toLowerCase();
  return AUDIO_EXTENSIONS.includes(ext);
}

export function validateMediaFile(file: File, allowedExt: string[], maxMb: number): string | null {
  const ext = "." + (file.name.split(".").pop() ?? "").toLowerCase();
  if (!allowedExt.includes(ext)) return `Unsupported format "${ext}". Use ${allowedExt.join(", ").toUpperCase()}.`;
  const audio = isAudioFile(file);
  const expectedType = audio ? file.type.startsWith("audio/") : file.type.startsWith("video/");
  if (file.type && file.type !== "application/octet-stream" && !expectedType && ext !== ".mkv")
    return "The selected file type does not match its extension.";
  if (file.size === 0) return "That file is empty.";
  if (file.size > maxMb * 1024 * 1024) return `File is ${formatBytes(file.size)}; the limit is ${maxMb} MB.`;
  return null;
}

interface Props {
  file: File | null;
  onSelect: (file: File) => void;
  onRemove: () => void;
  error: string | null;
  disabled?: boolean;
  allowedExtensions: string[];
  maxMb: number;
}

export function UploadDropzone({ file, onSelect, onRemove, error, disabled, allowedExtensions, maxMb }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);

  useEffect(() => {
    if (!file) { setUrl(null); setDuration(null); setPreviewFailed(false); return; }
    const u = URL.createObjectURL(file);
    setUrl(u); setDuration(null); setPreviewFailed(false);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const pick = (f?: File | null) => { if (f && !disabled) onSelect(f); };
  const audio = file ? isAudioFile(file) : false;

  if (file) {
    return (
      <div className="space-y-3">
        <div className={cn("overflow-hidden rounded-2xl border border-white/10 bg-black/40", audio && "p-4")}>
          {url && !previewFailed ? (
            audio ? (
              <audio src={url} controls preload="metadata" className="w-full"
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
                onError={() => setPreviewFailed(true)} />
            ) : (
              <video src={url} controls preload="metadata" className="aspect-video w-full bg-black"
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
                onError={() => setPreviewFailed(true)} />
            )
          ) : (
            <div className={cn("grid place-items-center text-center text-sm text-slate-400", !audio && "aspect-video")}>
              <div>{audio ? <Music2 className="mx-auto mb-2 h-10 w-10 text-slate-500" /> : <FileVideo className="mx-auto mb-2 h-10 w-10 text-slate-500" />}
                Preview isn't available for this format in your browser,<br />but it will still be processed.</div>
            </div>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-white" title={file.name}>{file.name}</p>
            <p className="text-xs text-slate-400">
              {formatBytes(file.size)}{duration != null && <> · {formatDuration(duration)}</>}
            </p>
          </div>
          <Button variant="destructive" size="sm" onClick={onRemove} disabled={disabled} aria-label="Remove media">
            <Trash2 className="h-4 w-4" /> Remove
          </Button>
        </div>
        {error && <ErrorLine text={error} />}
      </div>
    );
  }

  return (
    <div>
      <motion.div
        role="button" tabIndex={0} aria-label="Upload video or audio"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") inputRef.current?.click(); }}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files?.[0]); }}
        animate={{ scale: dragging ? 1.015 : 1 }}
        className={cn(
          "group flex cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors",
          dragging ? "border-brand-purple bg-brand-purple/10" : "border-white/15 bg-white/[0.02] hover:border-brand-purple/60 hover:bg-white/[0.05]",
        )}>
        <motion.span animate={{ y: dragging ? -6 : 0 }}
          className="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-brand-purple/30 to-brand-blue/30 ring-1 ring-white/10">
          <UploadCloud className="h-8 w-8 text-violet-200" />
        </motion.span>
        <div>
          <p className="font-display text-lg font-semibold text-white">Drag &amp; drop your video or audio here</p>
          <p className="mt-1 text-sm text-slate-400">or <span className="text-brand-purple underline-offset-2 group-hover:underline">browse files</span></p>
        </div>
        <p className="text-xs text-slate-500">{allowedExtensions.map((e) => e.slice(1).toUpperCase()).join(" · ")} · up to {maxMb} MB</p>
        <input ref={inputRef} type="file" hidden
          accept={[...allowedExtensions, "video/*", "audio/*"].join(",")}
          onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </motion.div>
      {error && <div className="mt-3"><ErrorLine text={error} /></div>}
    </div>
  );
}

export function ErrorLine({ text }: { text: string }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{text}</span>
    </div>
  );
}
