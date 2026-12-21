import { hash32 } from "@/lib/layout/random";

/** Side of the repeating square of sky the clouds live in; the courier is always near its middle. */
export const SKY_CELL = 1400;
export const PUFFS_PER_CLOUD = 5;
/** Metres per second the wind pushes every cloud along +x. */
export const WIND = 2.2;

export interface SkyPuff {
  dx: number;
  dy: number;
  dz: number;
  /** Radius in world units. */
  r: number;
}

export interface SkyCloud {
  x: number;
  z: number;
  y: number;
  /** Each cloud drifts a little faster or slower than the wind, so the sky does not move as one sheet. */
  drift: number;
  puffs: SkyPuff[];
}

/** Cloud `i`: a flat-bottomed cluster of puffs at 110 to 190 units up. Seeded by index, so every visit has the same sky. */
export function planSkyCloud(i: number): SkyCloud {
  const h = (k: string) => (hash32(`skycloud:${i}:${k}`) % 10_000) / 10_000;
  const size = 22 + h("s") * 26;
  const puffs: SkyPuff[] = [];
  for (let k = 0; k < PUFFS_PER_CLOUD; k++) {
    const along = (k / (PUFFS_PER_CLOUD - 1) - 0.5) * 2;
    // Bigger puffs in the middle, small ones at the ends, a little bump on top.
    const r = size * (0.55 + 0.45 * (1 - Math.abs(along)) + h(`r${k}`) * 0.2);
    puffs.push({ dx: along * size * 1.5, dy: (1 - Math.abs(along)) * size * 0.25 + h(`y${k}`) * size * 0.1, dz: (h(`z${k}`) - 0.5) * size * 0.8, r });
  }
  return { x: h("x") * SKY_CELL, z: h("z") * SKY_CELL, y: 110 + h("y") * 80, drift: 0.7 + h("d") * 0.6, puffs };
}

/** Wraps `v` into the cell of width `span` centred on `center`, so a cloud leaving one side comes back on the other. */
export function wrapAround(v: number, center: number, span = SKY_CELL): number {
  return center + ((((v - center + span / 2) % span) + span) % span) - span / 2;
}

/** World x of a cloud at time `t` seconds. */
export function cloudXAt(c: SkyCloud, t: number): number {
  return c.x + t * WIND * c.drift;
}
