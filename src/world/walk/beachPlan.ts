import { hash32 } from "@/lib/layout/random";
import { districtSignature } from "@/lib/layout/colorRoll";
import type { LayoutModel } from "@/types";
import type { Footprint } from "../stream/collision";
import { PROP_ASSETS } from "../assets";
import { BEACH_VERGE } from "../beach";
import { REAL_SIZE } from "../fruit";
import { isOnIsland, planIsland } from "../island";
import { RING_WIDTH, townStreets } from "../streetNetwork";
import { planHarbor } from "./harborPlan";
import { allProps, meadowsFor, planWindmill, propKeepOut, type PropItem } from "./propPlan";
import { PLAYER_SCALE } from "./state";
import { planVendors } from "./vendorPlan";

/** Least ring-road length between one beach spot and the next, and the decor budget each spot costs. */
const SPOT_STEP = 19;
const SPOT_BUDGET = 45;
/** Ring-road length between lifeguard towers, and at least this many other spots between two of them (a small tier is not all towers). */
const TOWER_EVERY = 220;
const TOWER_SPOTS = 6;
/** The grass verge's own width plus a step of sand before anything stands on the beach. */
const SAND_FROM = RING_WIDTH / 2 + BEACH_VERGE + 1;
/** Kept clear of the water's edge (beyond it the island's sandy rim bevels down). */
const SHORE_CLEAR = 1.6;

const WHITE = "#ffffff";
const PS = PLAYER_SCALE;
const size = (name: string) => PROP_ASSETS.find((a) => a.name === name) ?? PROP_ASSETS[0];

/** What stands at one spot on the beach: a seeded pick, weighted towards the palms the beach is known for. */
type Vignette = "coconuts" | "bananas" | "umbrella" | "huts" | "castle" | "boat";
const VIGNETTES: ReadonlyArray<[Vignette, number]> = [
  ["coconuts", 30],
  ["umbrella", 22],
  ["bananas", 12],
  ["huts", 14],
  ["castle", 11],
  ["boat", 11],
];
/** On a deep beach the spots come in two staggered rows: shade and huts towards the verge, play and boats towards the water. */
const BACK_ROW: ReadonlyArray<[Vignette, number]> = [
  ["coconuts", 40],
  ["bananas", 20],
  ["huts", 25],
  ["umbrella", 15],
];
const FRONT_ROW: ReadonlyArray<[Vignette, number]> = [
  ["umbrella", 35],
  ["castle", 22],
  ["boat", 23],
  ["coconuts", 20],
];
/** Sand at least this deep takes two rows. */
const TWO_ROWS = 12;

/** How much ground an item keeps for itself on the beach: palms and bananas only their stems (people walk under the leaves). */
function radiusOf(it: PropItem): number {
  if (it.asset === "tree-coconut" || it.asset === "tree-banana") return 1.1;
  if (it.asset === "beach-bits") return 0.4 * it.scale;
  // The parasol keeps only its pole's patch: its loungers sit in its shade.
  if (it.asset === "beach-umbrella") return 0.5;
  const s = size(it.asset);
  return 0.5 * Math.max(s.width, s.depth) * it.scale;
}

const beachCache = new WeakMap<object, Map<number, PropItem[]>>();

/**
 * The beach (D-120, growing D-118's banana groves): spots at even steps round the ring road, on the sand between its grass verge and
 * the water, each with a seeded vignette: a coconut grove leaning out to sea, a banana grove, a parasol with two loungers facing the
 * water, a row of bathing huts by the verge, a sandcastle with shells and starfish, or a rowboat pulled up on the sand; a lifeguard
 * tower watches every TOWER_EVERY of shore, and lone palms fill in between. Huts, parasols, loungers and boats take the signature tone
 * of the nearest top-level folder, so the beach reads which part of the repository it fronts. Everything gives way to the ring's stalls
 * and shows, the windmill, the paddocks, the harbour pier and every other prop; at most one spot per SPOT_BUDGET of decor. Cached.
 */
export function planBeach(layout: LayoutModel, budget: number): PropItem[] {
  const per = beachCache.get(layout) ?? beachCache.set(layout, new Map()).get(layout)!;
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
  const tops = layout.districts.filter((d) => !d.path.includes("/"));
  const toneAt = (x: number, z: number): string => {
    let best = "";
    let bd = Infinity;
    for (const d of tops) {
      const dx = Math.max(Math.abs(x - d.x) - d.width / 2, 0);
      const dz = Math.max(Math.abs(z - d.z) - d.length / 2, 0);
      const dd = Math.hypot(dx, dz);
      if (dd < bd) {
        bd = dd;
        best = d.path;
      }
    }
    return districtSignature(best);
  };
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

  const clear = (x: number, z: number, r: number): boolean => {
    if (!isOnIsland(island, x, z)) return false;
    // Off the water's edge in every direction.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (!isOnIsland(island, x + dx * (r + SHORE_CLEAR), z + dz * (r + SHORE_CLEAR))) return false;
    if (Math.abs(x - pier.x) < pier.width / 2 + 9 + r && z > pier.z0 - 12) return false;
    if (mill && Math.hypot(x - mill.x, z - mill.z) < mill.scale * 1.6 + 4 + r) return false;
    if (meadows.some((m) => Math.hypot(x - m.x, z - m.z) < 14 + r)) return false;
    if (vendors.some((v) => Math.hypot(x - v.x, z - v.z) < 8 + r)) return false;
    if (props(x, z, r)) return false;
    return !out.some((o) => Math.hypot(o.x - x, o.z - z) < radiusOf(o) + r + 0.3);
  };
  /** Places a whole vignette or none of it, so a parasol never stands without its loungers. */
  const all = (items: PropItem[], need = items.length): number => {
    const kept: PropItem[] = [];
    for (const it of items) {
      const r = radiusOf(it);
      if (clear(it.x, it.z, r) && !kept.some((o) => Math.hypot(o.x - it.x, o.z - it.z) < radiusOf(o) + r + 0.2)) kept.push(it);
    }
    if (kept.length < need) return 0;
    out.push(...kept);
    return kept.length;
  };

  // Evenly all the way round; a bigger ring spreads the spots further apart rather than drawing more than the tier allows.
  const n = Math.min(Math.floor(length / SPOT_STEP), Math.round(budget / SPOT_BUDGET));
  const step = length / Math.max(1, n);
  const start = (hash32(`${layout.repoId}#beach`) % 1000) / 1000;
  let sinceTower = TOWER_EVERY * 0.6;
  let spotsSince = TOWER_SPOTS - 2;
  // Slot j: the back row (or the only row) on even j, the front row half a step on.
  for (let j = 0; j < 2 * n; j++) {
    const k = j >> 1;
    const front = j % 2 === 1;
    const p = at(((j / 2 + start) * step) % length);
    if (!front) {
      sinceTower += step;
      spotsSince++;
    }
    // Outward: the side of the road away from the town.
    let nx = -p.tz;
    let nz = p.tx;
    if (nx * p.x + nz * p.z < 0) {
      nx = -nx;
      nz = -nz;
    }
    let edge = 0;
    while (edge < 200 && isOnIsland(island, p.x + nx * (edge + 0.5), p.z + nz * (edge + 0.5))) edge += 0.5;
    const sand = edge - SHORE_CLEAR - SAND_FROM;
    if (sand < 4 || (front && sand < TWO_ROWS)) continue;
    const row: -1 | 0 | 1 = sand < TWO_ROWS ? -1 : front ? 1 : 0;
    // A point on the sand: u from the verge (0) to the water (1) of this row's band, `along` the shore, `out` more towards the water.
    const spot = (u: number, along: number, out = 0) => {
      const d = SAND_FROM + (row === -1 ? u : row === 0 ? u * 0.5 : 0.5 + u * 0.5) * sand + out;
      return { x: p.x + nx * d + p.tx * along, z: p.z + nz * d + p.tz * along };
    };
    const seaward = Math.atan2(nx, nz); // a model's front (+z) to the sea
    const tone = toneAt(p.x, p.z);
    const h = hash32(`${layout.repoId}#beach${j}`);
    const jitter = (i: number, span: number) => ((((h >>> (i * 3)) & 63) / 63) - 0.5) * span;
    const palm = (u: number, along: number, i: number): PropItem => {
      const q = spot(u, along);
      const s = hash32(`${h}:palm${i}`);
      // The model leans to its +x: turned so it leans out over the sand towards the water, a little each way.
      return { asset: "tree-coconut", ...q, rotationY: Math.atan2(-nz, nx) + ((s % 100) / 100 - 0.5) * 1.3, scale: (PS * (0.92 + (s % 7) * 0.04)) / REAL_SIZE, wall: WHITE, roof: WHITE, accent: WHITE };
    };

    // A lifeguard tower first, where one is due and the sand is deep enough to sit it mid-beach.
    if (!front && sinceTower >= TOWER_EVERY && spotsSince >= TOWER_SPOTS && sand >= 7) {
      const q = spot(row === -1 ? 0.5 : 0.9, 0);
      if (all([{ asset: "lifeguard-tower", ...q, rotationY: seaward, scale: PS, wall: WHITE, roof: WHITE, accent: WHITE }]) > 0) {
        sinceTower = 0;
        spotsSince = 0;
        continue;
      }
    }

    const table = row === -1 ? VIGNETTES : row === 0 ? BACK_ROW : FRONT_ROW;
    let roll = h % table.reduce((a, [, w]) => a + w, 0);
    let pick: Vignette = "coconuts";
    for (const [v, w] of table) {
      if (roll < w) {
        pick = v;
        break;
      }
      roll -= w;
    }
    if (pick === "huts" && sand < 3 * PS) pick = "umbrella";

    let placed = 0;
    if (pick === "coconuts") {
      const count = 2 + (h % 2);
      const items = Array.from({ length: count }, (_, i) => palm(0.4 + jitter(i, 0.45), (i - (count - 1) / 2) * 3.6 + jitter(i + 4, 1.2), i));
      placed = all(items, 1);
    } else if (pick === "bananas") {
      const count = 2 + (h % 2);
      const items: PropItem[] = Array.from({ length: count }, (_, i) => {
        const q = spot(0.55 + jitter(i, 0.3), (i - (count - 1) / 2) * 3);
        const s = hash32(`${h}:plant${i}`);
        return { asset: "tree-banana", ...q, rotationY: (s % 628) / 100, scale: (PS * (1.02 + (s % 5) * 0.05)) / REAL_SIZE, wall: WHITE, roof: WHITE, accent: WHITE };
      });
      placed = all(items, 1);
    } else if (pick === "umbrella") {
      // The loungers' feet (their -z) point to the sea, either side of the parasol.
      const feet = Math.atan2(-nx, -nz);
      const u = 0.45 + jitter(0, 0.25);
      const q = spot(u, 0);
      const towel = districtSignature(`${tone}#towel${k}`);
      const items: PropItem[] = [{ asset: "beach-umbrella", ...q, rotationY: (h % 628) / 100, scale: PS, wall: towel, roof: WHITE, accent: tone }];
      for (const side of [-1, 1]) {
        const l = spot(u, side * 0.85 * PS, 2);
        items.push({ asset: "beach-lounger", ...l, rotationY: feet + side * 0.12, scale: PS, wall: tone, roof: WHITE, accent: WHITE });
      }
      placed = all(items);
    } else if (pick === "huts") {
      // A row of bathing huts by the verge, doors to the sea, in the folder's tone and its neighbours on the roof palette.
      const count = 2 + (h % 3);
      const items: PropItem[] = Array.from({ length: count }, (_, i) => {
        const q = spot(0.12, (i - (count - 1) / 2) * 1.45 * PS);
        return { asset: "beach-hut", ...q, rotationY: seaward, scale: PS, wall: i % 2 === 0 ? tone : WHITE, roof: i % 2 === 0 ? WHITE : tone, accent: WHITE };
      });
      placed = all(items, 2);
    } else if (pick === "castle") {
      const q = spot(0.78, jitter(0, 3));
      const b = spot(0.68, 2.6 + jitter(1, 1));
      placed = all([
        { asset: "sandcastle", ...q, rotationY: seaward + jitter(2, 0.8), scale: PS, wall: WHITE, roof: tone, accent: districtSignature(`${tone}#bucket`) },
        { asset: "beach-bits", ...b, rotationY: (h % 628) / 100, scale: PS, wall: WHITE, roof: WHITE, accent: WHITE },
      ], 1);
    } else {
      // Pulled up on the sand near the water, lying along the shore, with driftwood and shells.
      const q = spot(0.86, jitter(0, 4));
      const b = spot(0.6, -3 + jitter(1, 1.5));
      placed = all([
        { asset: "rowboat", ...q, rotationY: Math.atan2(p.tx, p.tz) + jitter(2, 0.7), scale: PS * 1.25, wall: tone, roof: WHITE, accent: WHITE },
        { asset: "beach-bits", ...b, rotationY: (h % 628) / 100, scale: PS, wall: WHITE, roof: WHITE, accent: WHITE },
      ], 1);
    }
    // A lone palm between spots, so the shore never runs bare for long.
    if (placed > 0 && !front && pick !== "coconuts" && h % 3 !== 0) all([palm(0.3 + jitter(5, 0.3), step * 0.25, 9)]);
  }
  return out;
}

/**
 * What blocks the courier on the beach: palm and banana stems, the parasol's pole, the huts, the tower's legs, the boat, loungers and
 * sandcastles; shells and driftwood are walked over.
 */
export function beachFootprints(items: readonly PropItem[]): Footprint[] {
  const fp: Footprint[] = [];
  for (const it of items) {
    const s = size(it.asset);
    if (it.asset === "tree-coconut" || it.asset === "tree-banana") {
      const r = it.asset === "tree-coconut" ? 0.45 : 0.07 * s.width * it.scale;
      fp.push({ x: it.x, z: it.z, hw: r, hd: r, rotationY: it.rotationY, kind: "tree" });
    } else if (it.asset === "beach-umbrella") fp.push({ x: it.x, z: it.z, hw: 0.08 * it.scale, hd: 0.08 * it.scale, rotationY: 0, kind: "tree" });
    else if (it.asset !== "beach-bits") fp.push({ x: it.x, z: it.z, hw: (s.width / 2) * it.scale, hd: (s.depth / 2) * it.scale, rotationY: it.rotationY, kind: it.asset === "beach-hut" ? "building" : "well" });
  }
  return fp;
}
