import { hash32, mulberry32 } from "@/lib/layout/random";
import type { IslandPlan } from "../island";

/** Distance from the island's rounded rectangle, 0 on it. */
export function islandDistance(plan: IslandPlan, x: number, z: number): number {
  const hw = plan.width / 2;
  const hd = plan.depth / 2;
  const dx = Math.max(Math.abs(x) - (hw - plan.radius), 0);
  const dz = Math.max(Math.abs(z) - (hd - plan.radius), 0);
  return Math.max(0, Math.hypot(dx, dz) - plan.radius, Math.abs(x) - hw, Math.abs(z) - hd);
}

/** Water around the island is this wide before the far shore starts to rise. */
export const MOAT = 70;
export const SEABED = -6;

/** Smooth value noise on an integer lattice with a seeded hash: same seed, same hills, no `Math.random`. */
function lattice(seed: number, ix: number, iz: number): number {
  return mulberry32(hash32(`${seed}:${ix}:${iz}`))();
}
function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}
export function noise2(seed: number, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = lattice(seed, ix, iz);
  const b = lattice(seed, ix + 1, iz);
  const c = lattice(seed, ix, iz + 1);
  const d = lattice(seed, ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

/**
 * Height of the world at (x, z). The town and its island are flat (layout and snapshots stay as they are: buildings
 * stand on level pads), the moat is a seabed, and beyond it a ring of rolling hills rises toward the horizon.
 */
export function terrainHeight(seed: number, plan: IslandPlan, x: number, z: number): number {
  const d = islandDistance(plan, x, z);
  if (d <= 0) return 0;
  if (d < MOAT) return SEABED * smooth(Math.min(1, d / 12));
  const t = d - MOAT;
  const rise = smooth(Math.min(1, t / 90)); // from the water's edge up to hill height
  const far = smooth(Math.min(1, t / 700)); // taller toward the horizon
  const n = noise2(seed, x / 55, z / 55) * 0.65 + noise2(seed + 1, x / 21, z / 21) * 0.35;
  return SEABED + rise * (SEABED * -1 + 2 + (6 + far * 70) * (0.35 + n));
}

/** Height under the player. Zero on the island, so walking never leaves the flat town. */
export function groundHeight(seed: number, plan: IslandPlan, x: number, z: number): number {
  return Math.max(0, terrainHeight(seed, plan, x, z));
}
