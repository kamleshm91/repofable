import { hash32 } from "@/lib/layout/random";
import type { LayoutModel } from "@/types";
import { REAL_SIZE } from "../fruit";
import { isOnIsland, planIsland } from "../island";
import { RING_WIDTH, townStreets } from "../streetNetwork";
import { planHarbor } from "./harborPlan";
import { allProps, meadowsFor, planWindmill, propKeepOut, type PropItem } from "./propPlan";
import { PLAYER_SCALE } from "./state";
import { planVendors } from "./vendorPlan";

/** Least ring-road length between one banana grove and the next, decor budget per grove, how far in from the island's edge a grove
 * stands, and its plants' spacing. */
const GROVE_STEP = 30;
const GROVE_BUDGET = 120;
const SHORE_IN = 2.8;
const PLANT_GAP = 3;

const WHITE = "#ffffff";
const groveCache = new WeakMap<object, Map<number, PropItem[]>>();

/**
 * Banana groves on the beach (D-118): two or three plants at even steps round the ring road (at most one grove per GROVE_BUDGET of decor), on the shore side of it near the water,
 * walking round from a seeded start. A grove gives way to the ring's stalls and shows, the windmill, the paddocks, the harbour pier and
 * every other prop; a plant whose leaves would hang over open water is dropped. Planned after the vendors (which keep clear of the
 * town's props, not of these), cached per budget.
 */
export function planBananas(layout: LayoutModel, budget: number): PropItem[] {
  const per = groveCache.get(layout) ?? groveCache.set(layout, new Map()).get(layout)!;
  const hit = per.get(budget);
  if (hit) return hit;
  const out: PropItem[] = [];
  per.set(budget, out);
  const ring = townStreets(layout).find((r) => r.id === "ring-road");
  if (budget <= 0 || !ring || ring.points.length < 3) return out;
  const island = planIsland(layout.bounds, 0);
  const square = layout.landmarks.find((l) => l.kind === "square");
  const pier = planHarbor(island, undefined, layout.repoId, square?.x ?? 0).pier;
  const mill = planWindmill(layout, island);
  const meadows = meadowsFor(layout, budget);
  const vendors = planVendors(layout, budget);
  const props = propKeepOut(allProps(layout, budget));
  const pts = ring.points;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const length = cum[cum.length - 1];
  const at = (s: number) => {
    let i = 1;
    while (i < pts.length - 1 && cum[i] < s) i++;
    const a = pts[i - 1];
    const b = pts[i];
    const seg = cum[i] - cum[i - 1] || 1;
    const t = (s - cum[i - 1]) / seg;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: (b.x - a.x) / seg, tz: (b.z - a.z) / seg };
  };
  // Evenly all the way round; a bigger ring spreads them further apart rather than drawing more than the tier allows.
  const n = Math.min(Math.floor(length / GROVE_STEP), Math.round(budget / GROVE_BUDGET));
  const step = length / Math.max(1, n);
  const start = (hash32(`${layout.repoId}#bananas`) % 1000) / 1000;
  const reach = 1.25 * PLAYER_SCALE;
  for (let k = 0; k < n; k++) {
    const p = at(((k + start) * step) % length);
    // Outward: the side of the road away from the town.
    let nx = -p.tz;
    let nz = p.tx;
    if (nx * p.x + nz * p.z < 0) {
      nx = -nx;
      nz = -nz;
    }
    let edge = 0;
    while (edge < 80 && isOnIsland(island, p.x + nx * (edge + 1), p.z + nz * (edge + 1))) edge++;
    const back = edge - SHORE_IN;
    // Only where there is beach beyond the road's verge.
    if (back < RING_WIDTH / 2 + 3) continue;
    const g = hash32(`${layout.repoId}#grove${k}`);
    const count = 2 + (g % 2);
    for (let i = 0; i < count; i++) {
      const along = (i - (count - 1) / 2) * PLANT_GAP;
      const inward = ((hash32(`${g}:${i}`) % 100) / 100) * 0.9;
      const x = p.x + nx * (back - inward) + p.tx * along;
      const z = p.z + nz * (back - inward) + p.tz * along;
      // The leaves stay over the sand, not out over the water.
      if (!isOnIsland(island, x + nx * reach, z + nz * reach) || !isOnIsland(island, x + p.tx * reach, z + p.tz * reach) || !isOnIsland(island, x - p.tx * reach, z - p.tz * reach)) continue;
      if (Math.abs(x - pier.x) < pier.width / 2 + 9 && z > pier.z0 - 12) continue;
      if (mill && Math.hypot(x - mill.x, z - mill.z) < mill.scale * 1.6 + 4) continue;
      if (meadows.some((m) => Math.hypot(x - m.x, z - m.z) < 14)) continue;
      if (vendors.some((v) => Math.hypot(x - v.x, z - v.z) < 8)) continue;
      if (props(x, z, reach)) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < PLANT_GAP * 0.8)) continue;
      const h = hash32(`${g}:plant${i}`);
      out.push({ asset: "tree-banana", x, z, rotationY: (h % 628) / 100, scale: (PLAYER_SCALE * (1.02 + (h % 5) * 0.05)) / REAL_SIZE, wall: WHITE, roof: WHITE, accent: WHITE });
    }
  }
  return out;
}
