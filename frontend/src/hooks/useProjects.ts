import { useCallback, useEffect, useState } from "react";
import { api } from "@/services/api";
import type { Video } from "@/types";

export function useProjects() {
  const [projects, setProjects] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setProjects(await api.listVideos());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const remove = useCallback(async (id: string) => {
    await api.deleteVideo(id);
    setProjects((p) => p.filter((v) => v.id !== id));
  }, []);

  return { projects, loading, error, refresh, remove };
}
