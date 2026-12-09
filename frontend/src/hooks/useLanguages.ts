import { useEffect, useState } from "react";
import { api } from "@/services/api";
import { FALLBACK_LANGUAGES, FALLBACK_MEDIA_EXTENSIONS, type Language } from "@/types";

interface LangInfo {
  languages: Language[];
  maxUploadMb: number;
  allowedExtensions: string[];
  online: boolean;
}

const initial: LangInfo = {
  languages: FALLBACK_LANGUAGES,
  maxUploadMb: 500,
  allowedExtensions: FALLBACK_MEDIA_EXTENSIONS,
  online: true,
};

export function useLanguages(): LangInfo {
  const [info, setInfo] = useState<LangInfo>(initial);
  useEffect(() => {
    let alive = true;
    api.languages()
      .then((r) => alive && setInfo({
        languages: r.languages, maxUploadMb: r.max_upload_mb, allowedExtensions: r.allowed_extensions, online: true,
      }))
      .catch(() => alive && setInfo({ ...initial, online: false }));
    return () => { alive = false; };
  }, []);
  return info;
}

export function languageName(languages: Language[], code: string | null | undefined): string {
  if (!code) return "Unknown";
  if (code === "auto") return "Auto detect";
  return languages.find((l) => l.code === code)?.name ?? code.toUpperCase();
}
