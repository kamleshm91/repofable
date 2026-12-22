import type { DecorItem } from "../decor";
import type { LotLayout } from "@/types";
import type { Footprint } from "../stream/collision";
import { fitScale, pickAsset } from "./buildingKit";

/**
 * Half sizes (x, z) of what blocks the courier, as a share of the item's own scale. They follow what is DRAWN (see `decorToProps`: a fence, well and
 * fountain are `scale[0]` wide, a stall 1.1x, a hedge 1.2x, a tree canopy 1.5x), and for trees only the trunk blocks. Anything bigger is an invisible wall.
 * The courier's own radius (0.72) is added on top by `pushOut`. Flowerbeds and clouds are walk-through.
 */
const BLOCKS: Partial<Record<string, { hw: number; hd: number; kind: Footprint["kind"] }>> = {
  tree_round: { hw: 0.12, hd: 0.12, kind: "tree" },
  tree_pine: { hw: 0.16, hd: 0.16, kind: "tree" },
  bush: { hw: 0.5, hd: 0.5, kind: "tree" },
  fence: { hw: 0.5, hd: 0.06, kind: "fence" },
  lamp: { hw: 0.1, hd: 0.1, kind: "tree" },
  well: { hw: 0.42, hd: 0.42, kind: "well" },
  stall: { hw: 0.5, hd: 0.4, kind: "building" },
  fountain: { hw: 0.45, hd: 0.45, kind: "fountain" },
};

/** Collision footprints for the generated scenery, so trees, hedges, fences, wells and stalls block the walker. */
export function decorFootprints(items: readonly DecorItem[]): Footprint[] {
  const out: Footprint[] = [];
  for (const it of items) {
    const b = BLOCKS[it.piece];
    if (!b) continue;
    // A fence's depth is fixed (a rail is thin whatever its length); everything else scales with its width.
    out.push({ x: it.x, z: it.z, hw: b.hw * it.scale[0], hd: it.piece === "fence" ? 0.2 : b.hd * it.scale[0], rotationY: it.rotationY, kind: b.kind });
  }
  return out;
}

/** What the courier bumps into for each house: the model's own footprint, not the whole lot (which includes the garden). */
export function buildingFootprints(lots: readonly LotLayout[], hallId?: string): Footprint[] {
  return lots.map((l) => {
    const asset = pickAsset(l, l.fileId === hallId);
    const k = fitScale(asset, l);
    return { x: l.x, z: l.z, hw: (asset.width * k) / 2, hd: (asset.depth * k) / 2, rotationY: l.rotationY, kind: "building" as const };
  });
}
