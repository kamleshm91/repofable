import { create } from "zustand";
import type { WorldState } from "@/types";

/** UI and camera state (docs/architecture.md section 2). Layout data never lives here. */
interface WorldStore extends WorldState {
  /** Last pointer position in client pixels, for the hover tooltip. */
  pointer: { x: number; y: number };
  /** Debug only: frames per second, shown when the page is opened with ?stats=1. */
  fps: number | null;
  setHover: (id: string, x: number, y: number) => void;
  /** Clears hover only if it still points at `id`, so a late "pointer out" cannot erase a newer hover. */
  clearHoverIf: (id: string | null) => void;
  setFps: (fps: number) => void;
  reset: () => void;
}

const initial = {
  zoomLevel: "town",
  focusId: null,
  hoverId: null,
  selectedSymbolId: null,
  timeIndex: null,
  quality: "high",
  pointer: { x: 0, y: 0 },
  fps: null,
} as const satisfies Omit<WorldStore, "setHover" | "clearHoverIf" | "setFps" | "reset">;

export const useWorldStore = create<WorldStore>()((set, get) => ({
  ...initial,
  setHover: (id, x, y) => set({ hoverId: id, pointer: { x, y } }),
  clearHoverIf: (id) => {
    if (id === null || get().hoverId === id) set({ hoverId: null });
  },
  setFps: (fps) => set({ fps }),
  reset: () => set({ ...initial }),
}));
