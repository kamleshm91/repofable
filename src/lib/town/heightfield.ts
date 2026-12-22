import { pointObbDistance, pointSegment } from "../audit/geometry";
import { noise2 } from "./terrain";
import type { TownPlan } from "./types";

/*
 * One heightfield and one splat map for the whole town (D-057). Roads and plots are STAMPED into the heights, and painted into the
 * splat map, so there is no separate road mesh to z-fight with the ground and no double strips. Curbs and sidewalks are extra
 * meshes along edges only (renderer side). Pure and deterministic.
 */

export const SPLAT_CLASSES = ["road", "cobble", "grass", "dirt", "sand", "wetSand", "rock", "moss"] as const;
export type SplatClass = (typeof SPLAT_CLASSES)[number];
const IDX = Object.fromEntries(SPLAT_CLASSES.map((c, i) => [c, i])) as Record<SplatClass, number>;

const HEIGHT_CELL = 1; // a house sits 2 m inside its plot: bilinear reads of its corners must not reach the neighbour blend
const MAX_SPLAT_CELLS = 2_500_000;
const ROAD_BLEND = 3; // meters over which the ground rises to or falls from a road shoulder
const PAD_BLEND = 0.9;
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export interface TerrainField {
  minX: number;
  minZ: number;
  hCell: number;
  hx: number;
  hz: number;
  heights: Float32Array;
  sCell: number;
  sx: number;
  sz: number;
  /** 8 weights per cell (0..255, sum 255): road, cobble, grass, dirt, sand, wetSand, rock, moss. Pack into two RGBA textures for the GPU. */
  splat: Uint8Array;
  heightAt(x: number, z: number): number;
  splatAt(x: number, z: number): Uint8Array;
  dominantAt(x: number, z: number): SplatClass;
}

export function buildTerrainField(plan: TownPlan): TerrainField {
  const { minX, minZ, maxX, maxZ } = plan.bounds;
  const hx = Math.ceil((maxX - minX) / HEIGHT_CELL) + 1;
  const hz = Math.ceil((maxZ - minZ) / HEIGHT_CELL) + 1;
  const heights = new Float32Array(hx * hz);
  for (let j = 0; j < hz; j++) for (let i = 0; i < hx; i++) heights[j * hx + i] = plan.heightAt(minX + i * HEIGHT_CELL, minZ + j * HEIGHT_CELL);

  // ---- stamp heights: roads first (profile along the edge), then plazas and plots (flat pads)
  const stamp = (x0: number, z0: number, x1: number, z1: number, fn: (x: number, z: number) => { w: number; target: number }) => {
    const i0 = Math.max(0, Math.floor((x0 - minX) / HEIGHT_CELL));
    const i1 = Math.min(hx - 1, Math.ceil((x1 - minX) / HEIGHT_CELL));
    const j0 = Math.max(0, Math.floor((z0 - minZ) / HEIGHT_CELL));
    const j1 = Math.min(hz - 1, Math.ceil((z1 - minZ) / HEIGHT_CELL));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const { w, target } = fn(minX + i * HEIGHT_CELL, minZ + j * HEIGHT_CELL);
        if (w > 0) heights[j * hx + i] = heights[j * hx + i] * (1 - w) + target * w;
      }
  };
  for (const e of plan.edges) {
    const half = e.width / 2 + e.sidewalk;
    const ha = plan.heightAt(e.pa.x, e.pa.z);
    const hb = plan.heightAt(e.pb.x, e.pb.z);
    const m = half + ROAD_BLEND;
    stamp(Math.min(e.pa.x, e.pb.x) - m, Math.min(e.pa.z, e.pb.z) - m, Math.max(e.pa.x, e.pb.x) + m, Math.max(e.pa.z, e.pb.z) + m, (x, z) => {
      const s = pointSegment({ x, z }, e.pa, e.pb);
      return { w: 1 - smooth((s.dist - half) / ROAD_BLEND), target: ha + (hb - ha) * Math.min(1, Math.max(0, s.t)) };
    });
  }
  const pz = plan.plaza;
  const plazaH = plan.heightAt(pz.cx, pz.cz);
  stamp(pz.x0 - 4, pz.z0 - 4, pz.x1 + 4, pz.z1 + 4, (x, z) => {
    const d = Math.max(pz.x0 - x, x - pz.x1, pz.z0 - z, z - pz.z1, 0);
    return { w: 1 - smooth(d / 3), target: plazaH };
  });
  const byId = new Map(plan.buildings.map((b) => [b.id, b]));
  for (const p of plan.plots) {
    const b = byId.get(p.buildingId);
    if (!b) continue;
    // a lot is a terrace: its level follows the ground under the house but never strays far from the street in front of it
    const front = plan.heightAt(b.door.x, b.door.z);
    const level = Math.min(front + 0.9, Math.max(front - 0.5, plan.heightAt(p.x, p.z)));
    const r = Math.hypot(p.w, p.l) / 2 + PAD_BLEND;
    stamp(p.x - r, p.z - r, p.x + r, p.z + r, (x, z) => ({ w: 1 - smooth(pointObbDistance(p, { x, z }) / PAD_BLEND), target: level }));
  }
  const hAt = (x: number, z: number): number => {
    const fx = Math.min(hx - 1.001, Math.max(0, (x - minX) / HEIGHT_CELL));
    const fz = Math.min(hz - 1.001, Math.max(0, (z - minZ) / HEIGHT_CELL));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const a = heights[j * hx + i];
    const b = heights[j * hx + i + 1];
    const c = heights[(j + 1) * hx + i];
    const d = heights[(j + 1) * hx + i + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  };

  // ---- splat map
  let sCell = 1;
  while (((maxX - minX) / sCell) * ((maxZ - minZ) / sCell) > MAX_SPLAT_CELLS) sCell *= 1.25;
  const sx = Math.ceil((maxX - minX) / sCell) + 1;
  const sz = Math.ceil((maxZ - minZ) / sCell) + 1;
  const splat = new Uint8Array(sx * sz * 8);
  const shoreZ = plan.coast.shoreZ;
  const promZ = plan.coast.promenadeZ;
  for (let j = 0; j < sz; j++)
    for (let i = 0; i < sx; i++) {
      const x = minX + i * sCell;
      const z = minZ + j * sCell;
      const o = (j * sx + i) * 8;
      const shore = shoreZ(x);
      let cls: SplatClass = "grass";
      let alt: SplatClass | null = null;
      let mix = 0;
      if (z > shore - 2) cls = "wetSand";
      else if (z > shore - 6) {
        cls = "wetSand";
        alt = "sand";
        mix = smooth((shore - 2 - z) / 4);
      } else if (z > promZ + 4) cls = "sand";
      else {
        const hi = Math.min(hx - 2, Math.max(1, Math.round((x - minX) / HEIGHT_CELL)));
        const hj = Math.min(hz - 2, Math.max(1, Math.round((z - minZ) / HEIGHT_CELL)));
        const slope = Math.hypot(heights[hj * hx + hi + 1] - heights[hj * hx + hi - 1], heights[(hj + 1) * hx + hi] - heights[(hj - 1) * hx + hi]) / (2 * HEIGHT_CELL);
        if (slope > 0.45) cls = "rock";
        else {
          const n = noise2(plan.seed, x / 14, z / 14);
          const m = noise2(plan.seed + 5, x / 31, z / 31);
          alt = n > m ? "dirt" : "moss";
          mix = smooth((Math.max(n, m) - 0.62) / 0.3) * 0.55;
        }
      }
      const a = Math.round(255 * mix);
      splat[o + IDX[cls]] = 255 - a;
      if (alt) splat[o + IDX[alt]] += a;
    }
  const paint = (x0: number, z0: number, x1: number, z1: number, cls: SplatClass, dist: (x: number, z: number) => number, feather: number) => {
    const i0 = Math.max(0, Math.floor((x0 - minX) / sCell));
    const i1 = Math.min(sx - 1, Math.ceil((x1 - minX) / sCell));
    const j0 = Math.max(0, Math.floor((z0 - minZ) / sCell));
    const j1 = Math.min(sz - 1, Math.ceil((z1 - minZ) / sCell));
    const c = IDX[cls];
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const a = 1 - smooth(dist(minX + i * sCell, minZ + j * sCell) / feather);
        if (a <= 0) continue;
        const o = (j * sx + i) * 8;
        let sum = 0;
        for (let k = 0; k < 8; k++) {
          if (k === c) continue;
          const v = Math.round(splat[o + k] * (1 - a));
          splat[o + k] = v;
          sum += v;
        }
        splat[o + c] = 255 - sum;
      }
  };
  const segBox = (a: { x: number; z: number }, b: { x: number; z: number }, m: number): [number, number, number, number] => [Math.min(a.x, b.x) - m, Math.min(a.z, b.z) - m, Math.max(a.x, b.x) + m, Math.max(a.z, b.z) + m];
  // plaza and plot yards first, then sidewalks and carriageways, so streets always win at a junction
  paint(pz.x0 - 2, pz.z0 - 2, pz.x1 + 2, pz.z1 + 2, "cobble", (x, z) => Math.max(pz.x0 - x, x - pz.x1, pz.z0 - z, z - pz.z1, 0), 0.8);
  for (const e of plan.edges) {
    const half = e.width / 2 + e.sidewalk;
    const [x0, z0, x1, z1] = segBox(e.pa, e.pb, half + 1);
    paint(x0, z0, x1, z1, "cobble", (x, z) => Math.max(0, pointSegment({ x, z }, e.pa, e.pb).dist - half), 0.7);
  }
  for (const e of plan.edges) {
    const [x0, z0, x1, z1] = segBox(e.pa, e.pb, e.width / 2 + 1);
    const paved = e.stairs || e.cls === "boulevard" || e.cls === "promenade";
    paint(x0, z0, x1, z1, paved ? "cobble" : "road", (x, z) => Math.max(0, pointSegment({ x, z }, e.pa, e.pb).dist - e.width / 2), 0.5);
  }
  for (const d of plan.doorPaths) {
    const [x0, z0, x1, z1] = segBox(d.from, d.to, d.width);
    paint(x0, z0, x1, z1, "cobble", (x, z) => Math.max(0, pointSegment({ x, z }, d.from, d.to).dist - d.width / 2), 0.4);
  }
  for (const b of plan.buildings) {
    const r = Math.hypot(b.apron.w, b.apron.l) / 2 + 1;
    paint(b.apron.x - r, b.apron.z - r, b.apron.x + r, b.apron.z + r, "cobble", (x, z) => pointObbDistance(b.apron, { x, z }), 0.4);
  }
  for (const g of plan.gardens) {
    if (g.kind !== "flowerbed" && g.kind !== "veg-patch") continue;
    const r = Math.hypot(g.w, g.l) / 2 + 1;
    // inflated by half a cell so even a 0.5 m wide bed is hit by the 1 m grid
    paint(g.x - r, g.z - r, g.x + r, g.z + r, "dirt", (x, z) => Math.max(0, pointObbDistance(g, { x, z }) - 0.6 * sCell), 0.4);
  }

  const sAt = (x: number, z: number): Uint8Array => {
    const i = Math.min(sx - 1, Math.max(0, Math.round((x - minX) / sCell)));
    const j = Math.min(sz - 1, Math.max(0, Math.round((z - minZ) / sCell)));
    return splat.subarray((j * sx + i) * 8, (j * sx + i) * 8 + 8);
  };
  return {
    minX,
    minZ,
    hCell: HEIGHT_CELL,
    hx,
    hz,
    heights,
    sCell,
    sx,
    sz,
    splat,
    heightAt: hAt,
    splatAt: sAt,
    dominantAt: (x, z) => {
      const w = sAt(x, z);
      let best = 0;
      for (let k = 1; k < 8; k++) if (w[k] > w[best]) best = k;
      return SPLAT_CLASSES[best];
    },
  };
}
