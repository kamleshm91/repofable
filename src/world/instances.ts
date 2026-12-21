import type { Archetype, LotLayout } from "@/types";

export const ARCHETYPES: readonly Archetype[] = ["cottage", "townhouse", "tower", "barn", "hall", "workshop", "library", "shop", "cabin"];

/** One InstancedMesh per archetype: the group's array index is the instance id. */
export function groupLotsByArchetype(lots: readonly LotLayout[]): Record<Archetype, LotLayout[]> {
  const groups = Object.fromEntries(ARCHETYPES.map((a) => [a, [] as LotLayout[]])) as Record<Archetype, LotLayout[]>;
  for (const lot of lots) groups[lot.style.archetype].push(lot);
  return groups;
}

export interface LotTransform {
  position: [number, number, number];
  scale: [number, number, number];
  rotationY: number;
}

/** Transform for a unit box centered on the origin: it stands on the ground (y = 0). */
export function lotTransform(lot: LotLayout): LotTransform {
  return {
    position: [lot.x, lot.height / 2, lot.z],
    scale: [lot.width, lot.height, lot.length],
    rotationY: lot.rotationY,
  };
}
