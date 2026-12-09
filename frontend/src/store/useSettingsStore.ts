import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SubtitleStyle } from "@/types";

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  enabled: true,
  fontSize: 22,
  color: "#ffffff",
  bgOpacity: 0.65,
  position: "bottom",
};

interface SettingsState {
  defaultSource: string;
  defaultTarget: string;
  subtitle: SubtitleStyle;
  setDefaultSource: (v: string) => void;
  setDefaultTarget: (v: string) => void;
  setSubtitle: (patch: Partial<SubtitleStyle>) => void;
  resetSubtitle: () => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      defaultSource: "auto",
      defaultTarget: "en",
      subtitle: DEFAULT_SUBTITLE_STYLE,
      setDefaultSource: (defaultSource) => set({ defaultSource }),
      setDefaultTarget: (defaultTarget) => set({ defaultTarget }),
      setSubtitle: (patch) => set((s) => ({ subtitle: { ...s.subtitle, ...patch } })),
      resetSubtitle: () => set({ subtitle: DEFAULT_SUBTITLE_STYLE }),
    }),
    { name: "livesub.settings" },
  ),
);
