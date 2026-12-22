import { hash32 } from "../layout/random";

/*
 * A hillside that rises gently from the beach (south, +z) to the bell-tower square (north, -z).
 * Pure and seeded: the same repo always gets the same coast and hills.
 */

export const BEACH_DEPTH = 46; // promenade edge to the waterline
export const SEA_LEVEL = 0;
export const SLOPE = 0.032; // average rise over run up the hill: about 1.8 degrees, no stairs needed on the boulevard
export const STAIRS_ABOVE = 0.12; // a road steeper than this becomes stairs

function lattice(seed: number, ix: number, iz: number): number {
  return (hash32(`${seed}:${ix}:${iz}`) % 100_000) / 100_000;
}
const fade = (t: number) => t * t * (3 - 2 * t);

/** Smooth value noise in [0, 1]. */
export function noise2(seed: number, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fz = fade(z - iz);
  const a = lattice(seed, ix, iz);
  const b = lattice(seed, ix + 1, iz);
  const c = lattice(seed, ix, iz + 1);
  const d = lattice(seed, ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

/** Waterline z at x: a gentle bay with two scales of wobble, always south of the promenade by at least 30 m. */
export function makeShoreZ(promenadeZ: number, seed: number): (x: number) => number {
  return (x: number) => promenadeZ + BEACH_DEPTH + (noise2(seed, x / 90, 0.5) - 0.5) * 14 + (noise2(seed + 7, x / 23, 3.5) - 0.5) * 4;
}

/** Terrain height in meters. Towns sit on terraces: the height under a block is the average slope plus very low, wide hills. */
export function makeHeightAt(promenadeZ: number, seed: number): (x: number, z: number) => number {
  const shoreZ = makeShoreZ(promenadeZ, seed);
  return (x: number, z: number) => {
    const rise = (promenadeZ - z) * SLOPE;
    const hills = (noise2(seed + 3, x / 160, z / 160) - 0.5) * 4;
    const land = 1.1 + Math.max(0, rise) + hills * Math.min(1, Math.max(0, rise) / 6);
    // beach: from the promenade level down to the water in a smooth profile, below sea level beyond the waterline
    if (z > promenadeZ) {
      const t = (z - promenadeZ) / Math.max(1, shoreZ(x) - promenadeZ);
      return 1.1 * (1 - fade(Math.min(1, t))) - Math.max(0, t - 1) * 5;
    }
    return land;
  };
}
