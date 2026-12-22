import { hash32 } from "@/lib/layout/random";
import type { LayoutModel } from "@/types";
import { planMarket } from "./marketPlan";
import { planJunctions, signalPoles, type TownJunction } from "./junctionPlan";
import { townStreets } from "./streetNetwork";
import { allProps, meadowsFor, propKeepOut } from "./walk/propPlan";

/**
 * A monument at the corner of every crossroads (D-089), like the statue on a town's main corner. It honours the folder whose street
 * is the widest at that crossroads, whose name is on its plaque, and its kind follows that folder's name:
 *
 *   tests, specs          a clock column (tests keep time)
 *   docs, examples        a fountain
 *   src, lib, core, app   a statue on a stepped plinth
 *   anything else         seeded: statue, obelisk, clock column or fountain
 *
 * It stands on a round flower bed in the corner between two arms, clear of both streets' footpaths, the traffic lights, houses,
 * scenery and the market, and faces the junction. Biggest crossroads first, up to a cap per quality tier.
 */

export type MonumentKind = "statue" | "obelisk" | "clock" | "fountain";

export interface Monument {
  id: string;
  folderId: string;
  label: string;
  kind: MonumentKind;
  x: number;
  z: number;
  /** Front (+z, the plaque) faces the junction. */
  rotationY: number;
  /** Accent: the bronze, the stone tint or the water. */
  color: string;
}

/** Radius of the flower bed a monument stands on. */
export const MONUMENT_R = 2.3;

export const monumentCap = (budget: number): number => (budget >= 6000 ? 24 : budget >= 3000 ? 14 : budget > 0 ? 5 : 0);

const ACCENTS = ["#5FB8A0", "#E0B04A", "#C9B8A0", "#7FB0E0", "#D98A6A"] as const;

const segDist = (x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) => {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - (a.x + ex * t), z - (a.z + ez * t));
};

function kindFor(name: string, seed: number): MonumentKind {
  const n = name.toLowerCase();
  if (/^(tests?|specs?|__tests__|e2e)$/.test(n)) return "clock";
  if (/^(docs?|documentation|examples?|samples?)$/.test(n)) return "fountain";
  if (/^(src|lib|core|app|pkg|source)$/.test(n)) return "statue";
  return (["statue", "obelisk", "clock", "fountain"] as const)[seed % 4];
}

const cache = new WeakMap<LayoutModel, Map<number, Monument[]>>();

export function planMonuments(layout: LayoutModel, budget: number): Monument[] {
  const per = cache.get(layout) ?? cache.set(layout, new Map()).get(layout)!;
  const hit = per.get(budget);
  if (hit) return hit;
  const out = build(layout, budget);
  per.set(budget, out);
  return out;
}

function build(layout: LayoutModel, budget: number): Monument[] {
  const cap = monumentCap(budget);
  if (cap === 0) return [];
  const junctions = planJunctions(layout);
  const poles = signalPoles(junctions);
  const streets = townStreets(layout).filter((r) => r.kind === "street");
  const props = propKeepOut(allProps(layout, budget));
  const market = planMarket(layout);
  const meadows = meadowsFor(layout, budget);
  const byFolder = new Map(layout.districts.map((d) => [d.folderId, d] as const));
  const size = (j: TownJunction) => j.arms.reduce((s, a) => s + a.width, 0);
  const crosses = junctions.filter((j) => j.kind === "cross").sort((p, q) => size(q) - size(p) || (p.id < q.id ? -1 : 1));
  const out: Monument[] = [];
  // Apart by at least a fair share of the town each (half the side of the square a monument would get if spread evenly), so a big town's
  // monuments mark crossroads all over it rather than bunching where its widest streets meet (D-096).
  const apart = Math.max(20, Math.sqrt((layout.bounds.width * layout.bounds.depth) / cap) / 2);
  for (const j of crosses) {
    if (out.length >= cap) break;
    // The folder honoured: the widest street at the crossroads that belongs to a folder (the ring road belongs to the whole town).
    const own = j.arms.filter((a) => a.roadId.includes("#street-")).sort((p, q) => q.width - p.width || (p.roadId < q.roadId ? -1 : 1))[0];
    const folderId = own ? own.roadId.slice(0, own.roadId.indexOf("#street-")) : "";
    const d = byFolder.get(folderId);
    if (!d) continue;
    const seed = hash32(`${j.id}#monument`);
    // Corners between neighbouring arms, tried in a seeded order.
    const arms = [...j.arms].sort((p, q) => Math.atan2(p.ux, p.uz) - Math.atan2(q.ux, q.uz));
    const corners = arms.map((a, i) => [a, arms[(i + 1) % arms.length]] as const).sort((p, q) => hash32(`${seed}:${p[0].roadId}:${p[0].ux.toFixed(2)}`) - hash32(`${seed}:${q[0].roadId}:${q[0].ux.toFixed(2)}`));
    for (const [a, b] of corners) {
      const gap = Math.acos(Math.max(-1, Math.min(1, a.ux * b.ux + a.uz * b.uz)));
      if (gap < 0.9 || gap > 2.4) continue;
      let bx = a.ux + b.ux;
      let bz = a.uz + b.uz;
      const bl = Math.hypot(bx, bz);
      bx /= bl;
      bz /= bl;
      // Far enough out along the bisector to clear both streets' full width (footpaths included).
      const dist = (Math.max(a.width, b.width) / 2 + 1.2 + MONUMENT_R) / Math.sin(gap / 2);
      const x = j.x + bx * dist;
      const z = j.z + bz * dist;
      if (streets.some((r) => r.points.some((p, i) => i > 0 && segDist(x, z, r.points[i - 1], p) < r.width / 2 + MONUMENT_R + 0.6))) continue;
      if (layout.lots.some((l) => {
        const dx = x - l.x;
        const dz = z - l.z;
        const c = Math.cos(l.rotationY);
        const s = Math.sin(l.rotationY);
        return Math.abs(dx * c - dz * s) < l.width / 2 + MONUMENT_R + 0.8 && Math.abs(dx * s + dz * c) < l.length / 2 + MONUMENT_R + 0.8;
      })) continue;
      if (poles.some((p) => Math.hypot(p.x - x, p.z - z) < MONUMENT_R + 1.2)) continue;
      if (props(x, z, MONUMENT_R + 0.4)) continue;
      if (market && Math.hypot(x - market.x, z - market.z) < market.radius + MONUMENT_R + 3) continue;
      if (meadows.some((m) => Math.hypot(x - m.x, z - m.z) < 18)) continue;
      if (out.some((m) => Math.hypot(m.x - x, m.z - z) < apart)) continue;
      out.push({ id: `${j.id}#monument`, folderId, label: d.label, kind: kindFor(d.label, seed), x, z, rotationY: Math.atan2(j.x - x, j.z - z), color: ACCENTS[(seed >>> 3) % ACCENTS.length] });
      break;
    }
  }
  return out;
}

/** What a monument blocks: its flower bed (a square the bed's size, which the player walks round). */
export const monumentFootprints = (ms: readonly Monument[]) => ms.map((m) => ({ x: m.x, z: m.z, hw: MONUMENT_R * 0.85, hd: MONUMENT_R * 0.85, rotationY: m.rotationY, kind: "tree" as const }));

/** Keep-out discs for parked vehicles and stalls. */
export const monumentKeepOut = (ms: readonly Monument[]) => ms.map((m) => ({ x: m.x, z: m.z, r: MONUMENT_R + 1.5 }));
