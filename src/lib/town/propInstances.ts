import { hash32, mulberry32, round3 } from "../layout/random";
import type { TownPlan } from "./types";

/*
 * Instance data for the repeated pieces of the garden and street (D-060): fence panels, posts, bushes, trees, flowers, beds, lamps.
 * Everything that appears many times is an instance of one geometry, so the draw-call count does not grow with the town.
 */

export interface Panel {
  x: number;
  y: number;
  z: number;
  len: number;
  rot: number;
  h: number;
  t: number;
}
export interface Blob {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rot: number;
  tint: number;
}
export interface PropInstances {
  picket: Panel[];
  stone: Panel[];
  hedge: Blob[];
  posts: Array<{ x: number; y: number; z: number; h: number }>;
  bushes: Blob[];
  trees: Array<{ x: number; y: number; z: number; s: number; tint: number }>;
  flowers: Blob[];
  soil: Panel[];
  woodpiles: Panel[];
  lamps: Array<{ x: number; y: number; z: number }>;
}

const FLOWER_COLORS = ["#f2b21c", "#e8508c", "#9b5de5", "#ff7a3d", "#f5f0e6"];
export const flowerColor = (i: number) => FLOWER_COLORS[i % FLOWER_COLORS.length];

export function propInstances(plan: TownPlan, groundAt: (x: number, z: number) => number): PropInstances {
  const out: PropInstances = { picket: [], stone: [], hedge: [], posts: [], bushes: [], trees: [], flowers: [], soil: [], woodpiles: [], lamps: [] };
  for (const f of plan.fences) {
    for (let i = 1; i < f.pts.length; i++) {
      const a = f.pts[i - 1];
      const b = f.pts[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const n = Math.max(1, Math.round(len / 2));
      // panel rotation: its local x runs along the segment
      const rot = -Math.atan2(b.z - a.z, b.x - a.x);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        const x = a.x + (b.x - a.x) * t;
        const z = a.z + (b.z - a.z) * t;
        const y = groundAt(x, z);
        if (f.style === "hedge") {
          const r = mulberry32(hash32(`${f.id}:${i}:${k}`));
          out.hedge.push({ x, y: y + 0.45, z, sx: len / n / 2 + 0.25, sy: 0.55 + r() * 0.08, sz: 0.5, rot, tint: r() });
        } else {
          (f.style === "picket" ? out.picket : out.stone).push({ x, y, z, len: len / n, rot, h: f.style === "picket" ? 0.95 : 0.85, t: f.thickness });
        }
      }
      if (f.style !== "hedge") out.posts.push({ x: a.x, y: groundAt(a.x, a.z), z: a.z, h: 1.15 });
    }
    const last = f.pts[f.pts.length - 1];
    if (f.style !== "hedge") out.posts.push({ x: last.x, y: groundAt(last.x, last.z), z: last.z, h: 1.35 }); // gate posts a little taller
  }
  for (const g of plan.gardens) {
    const y = groundAt(g.x, g.z);
    const r = mulberry32(hash32(g.id));
    switch (g.kind) {
      case "bush":
        out.bushes.push({ x: g.x, y: y + 0.35, z: g.z, sx: 0.5 + r() * 0.12, sy: 0.4 + r() * 0.12, sz: 0.5 + r() * 0.12, rot: 0, tint: r() });
        break;
      case "tree":
        out.trees.push({ x: g.x, y, z: g.z, s: 0.85 + r() * 0.4, tint: r() });
        break;
      case "flowerbed": {
        out.soil.push({ x: g.x, y, z: g.z, len: g.w, rot: -g.rotationY, h: 0.18, t: g.l });
        const n = 7;
        for (let k = 0; k < n; k++) {
          const u = ((k + r() * 0.6) / n - 0.5) * (g.w - 0.2);
          const v = (r() - 0.5) * (g.l - 0.15);
          const c = Math.cos(g.rotationY);
          const s = Math.sin(g.rotationY);
          out.flowers.push({ x: round3(g.x + u * c + v * s), y: y + 0.28, z: round3(g.z - u * s + v * c), sx: 0.11, sy: 0.09, sz: 0.11, rot: 0, tint: Math.floor(r() * 5) / 5 });
        }
        break;
      }
      case "pot":
        out.flowers.push({ x: g.x, y: y + 0.3, z: g.z, sx: 0.2, sy: 0.16, sz: 0.2, rot: 0, tint: r() });
        out.soil.push({ x: g.x, y, z: g.z, len: 0.36, rot: -g.rotationY, h: 0.3, t: 0.36 });
        break;
      case "veg-patch":
        out.soil.push({ x: g.x, y, z: g.z, len: g.w, rot: -g.rotationY, h: 0.12, t: g.l });
        for (let k = 0; k < 8; k++) {
          const u = (r() - 0.5) * (g.w - 0.3);
          const v = (r() - 0.5) * (g.l - 0.2);
          const c = Math.cos(g.rotationY);
          const s = Math.sin(g.rotationY);
          out.bushes.push({ x: g.x + u * c + v * s, y: y + 0.25, z: g.z - u * s + v * c, sx: 0.16, sy: 0.14, sz: 0.16, rot: 0, tint: 0.3 + r() * 0.2 });
        }
        break;
      case "woodpile":
        out.woodpiles.push({ x: g.x, y, z: g.z, len: g.w, rot: -g.rotationY, h: 0.7, t: g.l });
        break;
      default:
        break;
    }
  }
  for (const p of plan.props) if (p.kind === "lamp") out.lamps.push({ x: p.x, y: groundAt(p.x, p.z), z: p.z });
  return out;
}
