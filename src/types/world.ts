// Mirrors docs/data-model.md section 6. UI state only, never persisted.
export type ZoomLevel = "town" | "district" | "building" | "room";

export interface WorldState {
  zoomLevel: ZoomLevel;
  focusId: string | null;
  hoverId: string | null;
  selectedSymbolId: string | null;
  timeIndex: number | null;
  quality: "high" | "medium" | "low";
}
