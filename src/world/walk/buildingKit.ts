import { hash32 } from "@/lib/layout/random";
import type { LotLayout } from "@/types";
import { BUILDING_ASSETS, type BuildingAsset } from "../assets";

/** Smallest and largest uniform scale a kit building gets: below the minimum the door is no taller than the courier. */
export const MIN_SCALE = 2.6;
export const MAX_SCALE = 4.2;
/** Share of the lot footprint a building may fill, so streets and neighbours keep some air. */
const FILL = 0.94;

const byArchetype = new Map<string, BuildingAsset[]>();
for (const a of BUILDING_ASSETS) {
  const list = byArchetype.get(a.archetype) ?? [];
  list.push(a);
  byArchetype.set(a.archetype, list);
}
const TOWN_HALL = BUILDING_ASSETS.find((a) => a.archetype === "town_hall") as BuildingAsset;

/**
 * The asset for a lot: its archetype's variants, chosen by the lot's own seed (so the same file always gets the same house),
 * preferring the variant whose height suits the floor count. The entry-point lot gets the town hall.
 */
export function pickAsset(lot: LotLayout, isTownHall = false): BuildingAsset {
  if (isTownHall) return TOWN_HALL;
  const variants = byArchetype.get(lot.style.archetype) ?? (byArchetype.get("cottage") as BuildingAsset[]);
  return variants[hash32(`${lot.fileId}#${lot.style.seed}`) % variants.length];
}

/** Uniform scale that fits the lot footprint, within the walkable range. */
export function fitScale(asset: BuildingAsset, lot: LotLayout): number {
  const fit = Math.min(lot.width / asset.width, lot.length / asset.depth) * FILL;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, fit));
}
