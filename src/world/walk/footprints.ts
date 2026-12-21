import type { DecorItem } from "../decor";
import type { Footprint } from "../stream/collision";

/** Half sizes (x, z) of what blocks the player, before the item's own scale. Flowerbeds and clouds are walk-through. */
const BLOCKS: Partial<Record<string, { hw: number; hd: number; kind: Footprint["kind"] }>> = {
  tree_round: { hw: 0.4, hd: 0.4, kind: "tree" },
  tree_pine: { hw: 0.4, hd: 0.4, kind: "tree" },
  bush: { hw: 0.9, hd: 0.9, kind: "tree" },
  fence: { hw: 1.0, hd: 0.15, kind: "fence" },
  lamp: { hw: 0.25, hd: 0.25, kind: "tree" },
  well: { hw: 1.2, hd: 1.2, kind: "well" },
  stall: { hw: 1.3, hd: 0.9, kind: "building" },
  fountain: { hw: 1.8, hd: 1.8, kind: "fountain" },
};

/** Collision footprints for the generated scenery, so trees, hedges, fences, wells and stalls block the walker. */
export function decorFootprints(items: readonly DecorItem[]): Footprint[] {
  const out: Footprint[] = [];
  for (const it of items) {
    const b = BLOCKS[it.piece];
    if (!b) continue;
    out.push({ x: it.x, z: it.z, hw: b.hw * it.scale[0], hd: b.hd * Math.max(it.scale[2], 1), rotationY: it.rotationY, kind: b.kind });
  }
  return out;
}
