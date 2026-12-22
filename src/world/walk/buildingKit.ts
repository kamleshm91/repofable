import { hash32 } from "@/lib/layout/random";
import type { LotLayout } from "@/types";
import { BUILDING_ASSETS, CHIMNEYS, DOORS, type BuildingAsset } from "../assets";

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

/** Scale caps for lots whose building would otherwise reach a street (D-095), set by `fitBuildingsToStreets` when the layout is made. */
const caps = new WeakMap<LotLayout, number>();
export function capScale(lot: LotLayout, scale: number): void {
  caps.set(lot, scale);
}

/** Uniform scale that fits the lot footprint, within the walkable range, and never so big that the building stands on a street. */
export function fitScale(asset: BuildingAsset, lot: LotLayout): number {
  const fit = Math.min(lot.width / asset.width, lot.length / asset.depth) * FILL;
  const s = Math.min(MAX_SCALE, Math.max(MIN_SCALE, fit));
  const cap = caps.get(lot);
  return cap !== undefined ? Math.min(s, cap) : s;
}

/** World position of a lot's chimney top (for smoke), from the asset's `socket_chimney`, scaled and turned like the building. */
export function chimneyWorld(lot: LotLayout, isTownHall = false): { id: string; x: number; y: number; z: number } | null {
  const asset = pickAsset(lot, isTownHall);
  const c = CHIMNEYS[asset.name];
  if (!c) return null;
  const s = fitScale(asset, lot);
  const cos = Math.cos(lot.rotationY);
  const sin = Math.sin(lot.rotationY);
  // Rotation about +Y by rotationY (three.js convention): x' = x cos + z sin, z' = -x sin + z cos.
  return { id: lot.fileId, x: lot.x + (c[0] * cos + c[2] * sin) * s, y: c[1] * s, z: lot.z + (-c[0] * sin + c[2] * cos) * s };
}

export interface DoorSpot {
  fileId: string;
  x: number;
  z: number;
}

/** World position of a lot's front door, from the asset's `socket_door`, scaled and turned like the building. */
export function doorWorld(lot: LotLayout, isTownHall = false): DoorSpot | null {
  const asset = pickAsset(lot, isTownHall);
  const d = DOORS[asset.name];
  if (!d) return null;
  const s = fitScale(asset, lot);
  const cos = Math.cos(lot.rotationY);
  const sin = Math.sin(lot.rotationY);
  return { fileId: lot.fileId, x: lot.x + (d[0] * cos + d[2] * sin) * s, z: lot.z + (-d[0] * sin + d[2] * cos) * s };
}
