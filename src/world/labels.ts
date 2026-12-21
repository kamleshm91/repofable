import { streetWidth } from "@/lib/layout";
import type { DistrictLayout } from "@/types";

export interface LabelPlan {
  folderId: string;
  text: string;
  /** Center and size on the ground plane, in world units. */
  x: number;
  z: number;
  width: number;
  height: number;
}

export const MAX_LABELS = 150;

/**
 * Chooses which districts get a ground label, and where it lies.
 * A label sits in the empty margin along its district's north edge: the layout keeps every
 * building at least `streetWidth(level) / 2` away from the edge, so labels never hide under buildings.
 * Only the biggest districts are labelled, to keep the aerial view readable.
 */
export function planLabels(districts: readonly DistrictLayout[], max = MAX_LABELS): LabelPlan[] {
  return districts
    .filter((d) => d.level >= 1)
    .sort((a, b) => b.width * b.length - a.width * a.length || (a.folderId < b.folderId ? -1 : 1))
    .slice(0, max)
    .map((d) => {
      const margin = streetWidth(d.level) / 2;
      const height = Math.min(2.4, margin * 0.8);
      const width = Math.min(d.width * 0.85, Math.max(height * 2, d.label.length * height * 0.6));
      return {
        folderId: d.folderId,
        text: d.label,
        x: d.x,
        z: d.z - d.length / 2 + margin / 2,
        width,
        height,
      };
    });
}
