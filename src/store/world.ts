import { create } from "zustand";
import type { DependencyLinks } from "@/lib/model/applyScan";
import type { HistoryModel, WorldState } from "@/types";
import type { InteriorLayout } from "@/world/interiorLayout";
import { TOWN, focusIdOf, isValidTarget, parentOf, selectedSymbolOf, zoomLevelOf, type FocusTarget, type TownNav } from "@/world/navigation";

/** UI and camera state (docs/architecture.md section 2). Layout data never lives here. */
interface WorldStore extends WorldState {
  /** Last pointer position in client pixels, for the hover tooltip. */
  pointer: { x: number; y: number };
  /** Debug only: frames per second, shown when the page is opened with ?stats=1. */
  fps: number | null;
  /** The typed focus; `zoomLevel` and `focusId` are always derived from it. */
  focus: FocusTarget;
  /** Lookup tables for the current town. Set when a town is shown, cleared on reset. */
  nav: TownNav | null;
  /** Night mode (a toggle in the HUD). It is a viewing preference, so it survives a reset like the quality tier. */
  /** The commit window for the time slider, once loaded. `timeIndex` (null = latest) indexes its commits. */
  history: HistoryModel | null;
  setHistory: (history: HistoryModel | null) => void;
  setTimeIndex: (index: number | null) => void;
  /** Import links between files, once a deep scan has run. */
  deps: { links: Map<string, DependencyLinks>; edgeCount: number } | null;
  setDeps: (deps: WorldStore["deps"]) => void;
  /** Draw every dependency, not only the selected file's. */
  showDeps: boolean;
  setShowDeps: (show: boolean) => void;
  /** The visitor asked their system for less motion: camera moves jump, and ambient life stays still. */
  reducedMotion: boolean;
  setReducedMotion: (reduced: boolean) => void;
  night: boolean;
  setNight: (night: boolean) => void;
  /** Automatic day cycle (walk mode): the clock runs and drives light, sky and windows. Off means the manual day or night toggle rules. */
  cycle: boolean;
  setCycle: (cycle: boolean) => void;
  setNav: (nav: TownNav | null) => void;
  /** Ignores targets that are not in the current town, so a stale click can never leave the state invalid. */
  focusOn: (target: FocusTarget) => void;
  goUp: () => void;
  /** Selects a symbol in the open file; cleared whenever the focus changes. */
  selectSymbol: (id: string | null) => void;
  /** The open building's interior, published by the Interior component while it is mounted. */
  interior: InteriorLayout | null;
  setInterior: (interior: InteriorLayout | null) => void;
  /** `true` once the user picked a tier (or the URL did): the frame-rate governor then leaves it alone. */
  /** Walk mode UI state: `prompt` is the interaction on offer ("Enter app.py"), `entering` the file being opened, `inside` the file whose interior the courier is in. */
  walk: { mode: boolean; prompt: string | null; entering: string | null; inside: string | null; aerial: boolean };
  setWalk: (patch: Partial<WorldStore["walk"]>) => void;
  qualityLocked: boolean;
  setQuality: (quality: WorldState["quality"], lock: boolean) => void;
  /** "kit" draws the GLB building kit; "box" is the plain grey-box fallback (`?models=box`), kept for weak devices and debugging. */
  buildingModels: "kit" | "box";
  setBuildingModels: (models: "kit" | "box") => void;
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
  focus: TOWN,
  nav: null,
  interior: null,
  walk: { mode: false, prompt: null, entering: null, inside: null, aerial: false },
  qualityLocked: false,
  buildingModels: "kit",
  night: false,
  cycle: false,
  history: null,
  deps: null,
  showDeps: false,
  reducedMotion: false,
} as const satisfies Omit<WorldStore, "setReducedMotion" | "setDeps" | "setShowDeps" | "setHistory" | "setTimeIndex" | "setNight" | "setCycle" | "setHover" | "clearHoverIf" | "setFps" | "reset" | "setNav" | "focusOn" | "goUp" | "selectSymbol" | "setInterior" | "setWalk" | "setQuality" | "setBuildingModels">;

export const useWorldStore = create<WorldStore>()((set, get) => ({
  ...initial,
  setNav: (nav) => set({ nav, focus: TOWN, zoomLevel: "town", focusId: null }),
  focusOn: (target) => {
    const { nav } = get();
    if (!nav || !isValidTarget(nav, target)) return;
    set({ focus: target, zoomLevel: zoomLevelOf(target), focusId: focusIdOf(target), hoverId: null, selectedSymbolId: selectedSymbolOf(target) });
  },
  goUp: () => {
    const { nav, focus } = get();
    if (!nav || focus.kind === "town") return;
    // Walking has no town-level zoom to step back through: closing the panel returns straight to the world.
    const up = get().walk.mode ? TOWN : parentOf(nav, focus);
    set({ focus: up, zoomLevel: zoomLevelOf(up), focusId: focusIdOf(up), hoverId: null, selectedSymbolId: selectedSymbolOf(up) });
  },
  setNight: (night) => set({ night }),
  setCycle: (cycle) => set({ cycle }),
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
  setDeps: (deps) => set({ deps }),
  setShowDeps: (showDeps) => set({ showDeps }),
  setHistory: (history) => set({ history, timeIndex: null }),
  setTimeIndex: (timeIndex) => set({ timeIndex }),
  setInterior: (interior) => set({ interior }),
  setWalk: (patch) => set((st) => ({ walk: { ...st.walk, ...patch } })),
  setQuality: (quality, lock) => set({ quality, qualityLocked: lock }),
  setBuildingModels: (buildingModels) => set({ buildingModels }),
  selectSymbol: (id) => set({ selectedSymbolId: id }),
  setHover: (id, x, y) => set({ hoverId: id, pointer: { x, y } }),
  clearHoverIf: (id) => {
    if (id === null || get().hoverId === id) set({ hoverId: null });
  },
  setFps: (fps) => set({ fps }),
  // The chosen quality tier belongs to the device, not to the town, so it survives a reset.
  reset: () => set({ ...initial, walk: { ...initial.walk, mode: get().walk.mode }, quality: get().quality, qualityLocked: get().qualityLocked, buildingModels: get().buildingModels, night: get().night, cycle: get().cycle, reducedMotion: get().reducedMotion }),
}));
