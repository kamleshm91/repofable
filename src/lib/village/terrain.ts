import { hash32 } from "../layout/random";
import type { Heightfield } from "@/types";

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Seeded 2D value noise in [-1, 1]. Pure: the same seed, x, z give the same value. */
export function valueNoise(seed: number, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const h = (a: number, b: number) => (hash32(`${seed}:${a}:${b}`) / 4294967296) * 2 - 1;
  const top = h(ix, iz) * (1 - fx) + h(ix + 1, iz) * fx;
  const bottom = h(ix, iz + 1) * (1 - fx) + h(ix + 1, iz + 1) * fx;
  return top * (1 - fz) + bottom * fz;
}

export const WATER_LEVEL = -0.35;
const BED = -1.2;
/** The bank rises from the river bed to the meadow over this many meters beyond the water's edge. */
export const BANK = 3;

export interface RiverShape {
  /** x of the river's center line at z. */
  xAt: (z: number) => number;
  halfWidth: number;
  band: number;
}

/** The river meanders a little (at most 2 m either side) so the bridges and banks stay inside the reserved band. */
export function riverShape(xr: number, seed: number, halfWidth: number, band: number): RiverShape {
  const phase = (seed % 628) / 100;
  return { xAt: (z) => xr + 1.4 * Math.sin(z / 55 + phase) + 0.6 * Math.sin(z / 23 + phase * 2), halfWidth, band };
}

export interface TerrainInput {
  seed: number;
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
  /** True where the village has built something (roads, plots). Sampled at coarse cell centers. */
  developed: (x: number, z: number) => boolean;
}

const CELL = 5;
const MARGIN = 160;

/** Rolling hills outside the village and a gentle swell inside, without the river valley (see groundHeight). */
export function buildTerrain(input: TerrainInput): Heightfield {
  const { seed, bounds } = input;
  const minX = Math.floor((bounds.minX - MARGIN) / CELL) * CELL;
  const minZ = Math.floor((bounds.minZ - MARGIN) / CELL) * CELL;
  const nx = Math.ceil((bounds.maxX + MARGIN - minX) / CELL) + 1;
  const nz = Math.ceil((bounds.maxZ + MARGIN - minZ) / CELL) + 1;
  // Distance to the nearest developed cell, by a two-pass chamfer transform (in cells).
  const dist = new Float32Array(nx * nz).fill(1e9);
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) if (input.developed(minX + ix * CELL, minZ + iz * CELL)) dist[iz * nx + ix] = 0;
  const relax = (i: number, j: number, c: number) => {
    if (dist[j] + c < dist[i]) dist[i] = dist[j] + c;
  };
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const i = iz * nx + ix;
      if (ix > 0) relax(i, i - 1, 1);
      if (iz > 0) relax(i, i - nx, 1);
      if (ix > 0 && iz > 0) relax(i, i - nx - 1, 1.414);
      if (ix < nx - 1 && iz > 0) relax(i, i - nx + 1, 1.414);
    }
  }
  for (let iz = nz - 1; iz >= 0; iz--) {
    for (let ix = nx - 1; ix >= 0; ix--) {
      const i = iz * nx + ix;
      if (ix < nx - 1) relax(i, i + 1, 1);
      if (iz < nz - 1) relax(i, i + nx, 1);
      if (ix < nx - 1 && iz < nz - 1) relax(i, i + nx + 1, 1.414);
      if (ix > 0 && iz < nz - 1) relax(i, i + nx - 1, 1.414);
    }
  }
  const heights: number[] = new Array<number>(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const x = minX + ix * CELL;
      const z = minZ + iz * CELL;
      const m = smooth(clamp01((dist[iz * nx + ix] * CELL - 20) / 120)); // 0 in the village, 1 well outside
      const hills = 16 * (0.5 + 0.5 * (0.65 * valueNoise(seed, x / 170, z / 170) + 0.35 * valueNoise(seed + 1, x / 61, z / 61)));
      const swell = 0.5 * valueNoise(seed + 2, x / 45, z / 45);
      const h0 = hills * m + swell * (1 - m);
      heights[iz * nx + ix] = Math.round(h0 * 100) / 100; // the river valley is carved on lookup (groundHeight), not baked
    }
  }
  return { minX, minZ, cell: CELL, nx, nz, heights };
}

/** Bilinear height at (x, z). Outside the field it clamps to the nearest edge. */
export function sampleHeight(f: Heightfield, x: number, z: number): number {
  const fx = Math.min(f.nx - 1.001, Math.max(0, (x - f.minX) / f.cell));
  const fz = Math.min(f.nz - 1.001, Math.max(0, (z - f.minZ) / f.cell));
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const h = (a: number, b: number) => f.heights[b * f.nx + a];
  return (h(ix, iz) * (1 - tx) + h(ix + 1, iz) * tx) * (1 - tz) + (h(ix, iz + 1) * (1 - tx) + h(ix + 1, iz + 1) * tx) * tz;
}

/** Height of the meadow after the river valley is cut: a steep bank (BANK m) from the bed up to the meadow. */
export function carveHeight(h0: number, dx: number, halfWidth: number): number {
  const t = smooth(clamp01((dx - halfWidth) / BANK));
  return BED + (h0 - BED) * t;
}

/** The ground height everything stands on: baked hills and swell, then the river carved by distance to its center line. */
export function groundHeight(plan: { terrain: Heightfield; river: { center: Array<{ x: number; z: number }>; halfWidth: number } }, x: number, z: number): number {
  const c = plan.river.center;
  const step = c.length > 1 ? c[1].z - c[0].z : 4;
  const f = Math.min(c.length - 1.001, Math.max(0, (z - c[0].z) / step));
  const i = Math.floor(f);
  const xc = c[i].x + (c[i + 1].x - c[i].x) * (f - i);
  return carveHeight(sampleHeight(plan.terrain, x, z), Math.abs(x - xc), plan.river.halfWidth);
}
