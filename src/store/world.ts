import { create } from "zustand";
import type { DependencyLinks } from "@/lib/model/applyScan";
import type { WorldState } from "@/types";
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
  /** Import links between files, once a deep scan has run. */
  deps: { links: Map<string, DependencyLinks>; edgeCount: number } | null;
  setDeps: (deps: WorldStore["deps"]) => void;
  /** Draw every dependency, not only the selected file's. */
  showDeps: boolean;
  setShowDeps: (show: boolean) => void;
  /** The visitor asked their system for less motion: camera moves jump, and ambient life stays still. */
  reducedMotion: boolean;
  setReducedMotion: (reduced: boolean) => void;
  /** Day mode: the clock is held at noon, sun at its peak. Mutually exclusive with the cycle and night (the setters below enforce it). */
  noon: boolean;
  setNoon: (noon: boolean) => void;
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
  walk: { mode: boolean; prompt: string | null; entering: string | null; inside: string | null; aerial: boolean; view: "third" | "first"; shop: string | null };
  setWalk: (patch: Partial<WorldStore["walk"]>) => void;
  /** Overlays: the pause menu (Esc) and the command palette ("/"). While either is open the world ignores keys. */
  ui: { pause: boolean; palette: boolean };
  setUi: (patch: Partial<WorldStore["ui"]>) => void;
  /** Photo mode (P): HUD hidden, free camera, depth of field, a fixed hour of the day (null = the normal clock). */
  photo: { on: boolean; hour: number | null; dof: number };
  setPhoto: (patch: Partial<WorldStore["photo"]>) => void;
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
  quality: "high",
  pointer: { x: 0, y: 0 },
  fps: null,
  focus: TOWN,
  nav: null,
  interior: null,
  walk: { mode: false, prompt: null, entering: null, inside: null, aerial: false, view: "third", shop: null },
  ui: { pause: false, palette: false },
  photo: { on: false, hour: null, dof: 3 },
  qualityLocked: false,
  buildingModels: "kit",
  night: false,
  // Day mode by default (D-100): the town opens in full daylight; the cycle and night are a click away in the menu.
  noon: true,
  cycle: false,
  deps: null,
  showDeps: false,
  reducedMotion: false,
} as const satisfies Omit<WorldStore, "setReducedMotion" | "setDeps" | "setShowDeps" | "setNight" | "setNoon" | "setCycle" | "setHover" | "clearHoverIf" | "setFps" | "reset" | "setNav" | "focusOn" | "goUp" | "selectSymbol" | "setInterior" | "setWalk" | "setUi" | "setPhoto" | "setQuality" | "setBuildingModels">;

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
  setNight: (night) => set(night ? { night, noon: false } : { night }),
  setCycle: (cycle) => set(cycle ? { cycle, noon: false } : { cycle }),
  setNoon: (noon) => set(noon ? { noon, cycle: false, night: false } : { noon }),
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
  setDeps: (deps) => set({ deps }),
  setShowDeps: (showDeps) => set({ showDeps }),
  setInterior: (interior) => set({ interior }),
  setUi: (patch) => set((st) => ({ ui: { ...st.ui, ...patch } })),
  setPhoto: (patch) => set((st) => ({ photo: { ...st.photo, ...patch } })),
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
  reset: () => set({ ...initial, walk: { ...initial.walk, mode: get().walk.mode }, quality: get().quality, qualityLocked: get().qualityLocked, buildingModels: get().buildingModels, night: get().night, noon: get().noon, cycle: get().cycle, reducedMotion: get().reducedMotion }),
}));
