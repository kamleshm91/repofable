import { hash32 } from "@/lib/layout/random";
import type { LayoutModel } from "@/types";
import { plazaRadius } from "./decor";
import { townStreets } from "./streetNetwork";

/**
 * The market square, planned like a real one (D-086). The town square is the repository's root, so its market is where the
 * neighbourhoods trade: one stall per top-level folder, its name on the stall's sign, its goods chosen by what the folder is
 * (docs sell books, tests sell jars of remedies, examples sell fruit...) and how full the counter is by how many files it holds.
 *
 *   rim        stalls with their backs to the edge, facing in, in arcs between the street entrances
 *   aisle      a clear walking ring in front of the counters (shoppers stand at the counters, townspeople stroll round)
 *   seating    benches facing the fountain, with flower planters between them
 *   centre     the fountain
 *
 * Every street that reaches the square keeps a clear entrance as wide as the street, festoon-light posts stand either side of it, and
 * no vehicle drives in. All in world units, deterministic, pure.
 */

export type Trade = "fruit" | "bakery" | "books" | "remedies" | "flowers" | "pottery" | "cloth";

export interface MarketStall {
  /** Top-level folder the stall stands for. */
  folderId: string;
  /** Painted on the sign. */
  label: string;
  trade: Trade;
  x: number;
  z: number;
  /** Model front (+z, the counter) faces the middle of the square. */
  rotationY: number;
  /** Awning stripe colour. */
  awning: string;
  /** 1 to 3: how many rows of goods (more files, fuller counter). */
  fill: number;
  /** Look of the seller behind the counter. */
  seller: { shirt: string; hat: string; hair: string };
  /** A shopper waiting at the counter (some stalls), with their look. */
  shopper: { shirt: string; hat: string; hair: string } | null;
}

export interface MarketPlan {
  x: number;
  z: number;
  radius: number;
  fountainR: number;
  /** Radius of the walking ring the strolling townspeople follow. */
  aisleR: number;
  /** Angles (radians, atan2(z, x)) and half-widths of the street entrances. */
  entrances: Array<{ angle: number; half: number }>;
  stalls: MarketStall[];
  benches: Array<{ x: number; z: number; rotationY: number }>;
  planters: Array<{ x: number; z: number }>;
  lamps: Array<{ x: number; z: number }>;
  /** Festoon-light posts round the rim, in order; strings run between neighbours (and across each entrance). */
  poles: Array<{ x: number; z: number }>;
  /** Crates and barrels beside stalls (set dressing that blocks). */
  crates: Array<{ x: number; z: number; rotationY: number }>;
}

/** Stall size, world units: counter width, depth front to back, and the awning height. */
export const STALL = { w: 5.2, d: 3.4, h: 4.9 } as const;
const BACK_GAP = 0.7;
/** A street this far beyond the square's rim (its field's lawn and a little more) gets a way into the square facing it. */
const APPROACH = 10;
/** Half the width of such a way in. */
const GATE_HALF = 2.6;
const STALL_GAP = 1.6;
const AWNINGS = ["#E0402C", "#2F78E0", "#1FB5A8", "#9A4FBF", "#FF9A1F", "#3FAE4A", "#E85A9B"] as const;
const SHIRTS = ["#E0602C", "#3A7BD5", "#2BAE8E", "#9A4FBF", "#E8B53A", "#D9466E", "#5C8A3A"] as const;
const HATS = ["#F2E6C9", "#2F4A7A", "#B8402C", "#3B2A20", "#FFD36B", "#1FB5A8"] as const;
const HAIR = ["#4B3524", "#2A1D14", "#8A5A2B", "#C98A3A", "#1E1E1E"] as const;

const last = (path: string) => (path.includes("/") ? path.slice(path.lastIndexOf("/") + 1) : path).toLowerCase();

/** What a folder's stall sells, from the folder's name; anything else gets a seeded everyday trade. */
export function tradeFor(path: string): Trade {
  const n = last(path);
  if (/^(docs?|documentation|wiki|guides?|manual|book|handbook|notes)$/.test(n)) return "books";
  if (/^(tests?|specs?|__tests__|e2e|testing|fixtures|benchmarks?|bench)$/.test(n)) return "remedies";
  if (/^(examples?|samples?|demos?|tutorials?|playground|sandbox|starter)$/.test(n)) return "fruit";
  if (/^(assets|static|public|images?|img|media|icons|fonts|art)$/.test(n)) return "flowers";
  if (/^(styles?|css|scss|themes?|templates?|layouts?|ui|components|views)$/.test(n)) return "cloth";
  if (/^(\.github|\.circleci|ci|scripts?|bin|tools?|build|config|configs|\.devcontainer|docker|deploy|infra|ops|\.vscode)$/.test(n)) return "pottery";
  if (/^(src|lib|app|core|pkg|packages|source|server|client|internal|main)$/.test(n)) return "bakery";
  return (["fruit", "bakery", "pottery", "cloth"] as const)[hash32(`${path}#trade`) % 4];
}

const wrap = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
/** Angular distance between two angles. */
const gap = (a: number, b: number) => {
  const d = Math.abs(wrap(a) - wrap(b));
  return Math.min(d, Math.PI * 2 - d);
};

/** Where streets reach the square: the angle at which each crosses the rim, and how wide (in angle) it must stay open. */
function findEntrances(layout: Pick<LayoutModel, "roads" | "bounds">, cx: number, cz: number, r: number): Array<{ angle: number; half: number }> {
  const out: Array<{ angle: number; half: number }> = [];
  for (const road of townStreets(layout)) {
    if (road.kind === "bridge") continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const len = Math.hypot(ex, ez);
      if (len < 1e-6) continue;
      // Samples along the segment that fall on the rim band.
      const steps = Math.ceil(len / 1);
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const px = a.x + ex * t - cx;
        const pz = a.z + ez * t - cz;
        const d = Math.hypot(px, pz);
        // Streets that cross the stall ring, and streets that stop at the rim: both need a way in.
        if (d < r - BACK_GAP - STALL.d - 0.5 || d > r + 3) continue;
        const angle = Math.atan2(pz, px);
        const half = Math.asin(Math.min(1, (road.width / 2 + 1.2) / Math.max(1, Math.min(d, r - STALL.d / 2))));
        const near = out.find((e) => gap(e.angle, angle) < Math.max(e.half, half));
        if (near) near.half = Math.max(near.half, half);
        else out.push({ angle, half });
      }
    }
  }
  // A square in its own field (D-098) has streets running past, not into it: a way in faces each of them, from its pavement across the
  // field's lawn margin, as wide as a footpath and a half.
  for (const road of townStreets(layout)) {
    if (road.kind === "bridge") continue;
    let best = { d: Infinity, x: 0, z: 0 };
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((cx - a.x) * ex + (cz - a.z) * ez) / (ex * ex + ez * ez || 1)));
      const x = a.x + ex * t;
      const z = a.z + ez * t;
      const d = Math.hypot(x - cx, z - cz);
      if (d < best.d) best = { d, x, z };
    }
    if (best.d - road.width / 2 > r + APPROACH) continue;
    const angle = Math.atan2(best.z - cz, best.x - cx);
    const half = Math.asin(Math.min(1, GATE_HALF / Math.max(1, r - STALL.d / 2)));
    if (!out.some((e) => gap(e.angle, angle) < e.half + half)) out.push({ angle, half });
  }
  // Merge entrances that overlap into one wider opening (as angular intervals).
  const iv = out.map((e) => ({ lo: wrap(e.angle) - e.half, hi: wrap(e.angle) + e.half })).sort((p, q) => p.lo - q.lo);
  const merged: Array<{ lo: number; hi: number }> = [];
  for (const v of iv) {
    const lastV = merged[merged.length - 1];
    if (lastV && v.lo <= lastV.hi) lastV.hi = Math.max(lastV.hi, v.hi);
    else merged.push({ ...v });
  }
  // The last may wrap round onto the first.
  if (merged.length > 1 && merged[merged.length - 1].hi - Math.PI * 2 >= merged[0].lo) {
    const lastV = merged.pop()!;
    merged[0] = { lo: lastV.lo - Math.PI * 2, hi: Math.max(merged[0].hi, lastV.hi - Math.PI * 2) };
  }
  return merged.map((v) => ({ angle: (v.lo + v.hi) / 2, half: (v.hi - v.lo) / 2 })).sort((p, q) => wrap(p.angle) - wrap(q.angle));
}

const cache = new WeakMap<object, MarketPlan | null>();

export function planMarket(layout: LayoutModel): MarketPlan | null {
  if (cache.has(layout)) return cache.get(layout) ?? null;
  const plan = buildMarket(layout);
  cache.set(layout, plan);
  return plan;
}

function buildMarket(layout: LayoutModel): MarketPlan | null {
  const square = layout.landmarks.find((l) => l.kind === "square");
  if (!square) return null;
  const r = plazaRadius(layout);
  const cx = square.x;
  const cz = square.z;
  const fountainR = Math.min(r * 0.4, 5) / 2;
  const at = (a: number, rad: number) => ({ x: cx + Math.cos(a) * rad, z: cz + Math.sin(a) * rad });
  const facing = (x: number, z: number) => Math.atan2(cx - x, cz - z);
  const entrances = findEntrances(layout, cx, cz, r);
  const open = (a: number, pad: number) => entrances.every((e) => gap(e.angle, a) > e.half + pad);

  // Stall slots: evenly spaced in each free arc between entrances (or round the whole rim when no street reaches it).
  const ringR = r - BACK_GAP - STALL.d / 2;
  const slotA = (STALL.w + STALL_GAP) / ringR;
  const slots: number[] = [];
  if (r >= 10) {
    if (entrances.length === 0) {
      const n = Math.floor((Math.PI * 2) / slotA);
      for (let i = 0; i < n; i++) slots.push((i / n) * Math.PI * 2);
    } else {
      for (let i = 0; i < entrances.length; i++) {
        const e0 = entrances[i];
        const e1 = entrances[(i + 1) % entrances.length];
        const from = wrap(e0.angle) + e0.half;
        let to = wrap(e1.angle) - e1.half;
        if (entrances.length === 1 || to <= from) to += Math.PI * 2;
        // Half a stall clear of each entrance edge.
        const halfStall = (STALL.w / 2 + 0.6) / ringR;
        const span = to - from - 2 * halfStall;
        if (span < 0) continue;
        const n = Math.floor(span / slotA) + 1;
        const step = n > 1 ? span / (n - 1) : 0;
        const start = from + halfStall + (n > 1 ? 0 : span / 2);
        for (let k = 0; k < n; k++) slots.push(start + k * step);
      }
    }
  }

  // One stall per top-level folder, the biggest first, as many as there are slots; spread over the slots so arcs fill evenly.
  const lots = layout.lots;
  const folders = layout.districts
    .filter((d) => d.level === 1)
    .map((d) => ({ d, files: lots.filter((l) => l.fileId.startsWith(d.folderId)).length }))
    .sort((p, q) => q.files - p.files || (p.d.path < q.d.path ? -1 : 1));
  const take = Math.min(folders.length, slots.length);
  const chosen = folders.slice(0, take).sort((p, q) => (p.d.path < q.d.path ? -1 : 1));
  const used = Array.from({ length: take }, (_, k) => slots[Math.floor(((k + 0.5) * slots.length) / take)]);
  const stalls: MarketStall[] = chosen.map(({ d, files }, k) => {
    const p = at(used[k], ringR);
    const h = hash32(`${d.folderId}#stall`);
    return {
      folderId: d.folderId,
      label: d.label || last(d.path) || d.path,
      trade: tradeFor(d.path),
      x: p.x,
      z: p.z,
      rotationY: facing(p.x, p.z),
      awning: AWNINGS[k % AWNINGS.length],
      fill: files >= 40 ? 3 : files >= 10 ? 2 : 1,
      seller: { shirt: SHIRTS[h % SHIRTS.length], hat: HATS[(h >>> 4) % HATS.length], hair: HAIR[(h >>> 8) % HAIR.length] },
      shopper: (h >>> 12) % 3 === 0 ? null : { shirt: SHIRTS[(h >>> 14) % SHIRTS.length], hat: HATS[(h >>> 18) % HATS.length], hair: HAIR[(h >>> 22) % HAIR.length] },
    };
  });

  // Empty slots get stacked crates and barrels against the rim, so the arc still reads as the market's edge.
  const crates: MarketPlan["crates"] = [];
  const free = slots.filter((a) => !used.includes(a));
  for (const a of free) {
    const p = at(a, r - BACK_GAP - 1.2);
    crates.push({ x: p.x, z: p.z, rotationY: facing(p.x, p.z) });
  }

  // Seating round the fountain: four benches on the diagonals facing it, planters on the axes between them, all clear of entrances' lines.
  const benches: MarketPlan["benches"] = [];
  const planters: MarketPlan["planters"] = [];
  const front = ringR - STALL.d / 2;
  const seatR = fountainR + 3.2;
  if (front - (seatR + 1) >= 4) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const p = at(a, seatR);
      benches.push({ x: p.x, z: p.z, rotationY: facing(p.x, p.z) });
      const q = at(a + Math.PI / 4, seatR + 0.4);
      planters.push(q);
    }
  }
  const inner = benches.length ? seatR + 1.2 : fountainR + 1.5;
  const aisleR = (inner + front) / 2;

  // Lamps light the aisle, on the seating ring's diagonals just outside the benches.
  const lamps = benches.map((b) => {
    const a = Math.atan2(b.z - cz, b.x - cx);
    return at(a, seatR + 1.6);
  });

  // Festoon posts: either side of each entrance on the rim, and between stall arcs if an arc is long.
  const poles: MarketPlan["poles"] = [];
  const rimR = r - 0.35;
  if (entrances.length) {
    for (const e of entrances) {
      poles.push(at(e.angle - e.half - 0.6 / rimR, rimR), at(e.angle + e.half + 0.6 / rimR, rimR));
    }
  } else {
    for (let i = 0; i < 6; i++) poles.push(at((i / 6) * Math.PI * 2, rimR));
  }
  poles.sort((p, q) => wrap(Math.atan2(p.z - cz, p.x - cx)) - wrap(Math.atan2(q.z - cz, q.x - cx)));
  // Long spans get a post in the middle so the strings do not cut across the square.
  const withMid: MarketPlan["poles"] = [];
  for (let i = 0; i < poles.length; i++) {
    const p = poles[i];
    const q = poles[(i + 1) % poles.length];
    withMid.push(p);
    const a0 = wrap(Math.atan2(p.z - cz, p.x - cx));
    let a1 = wrap(Math.atan2(q.z - cz, q.x - cx));
    if (a1 <= a0) a1 += Math.PI * 2;
    const n = Math.floor(((a1 - a0) * rimR) / 14);
    for (let k = 1; k <= n; k++) {
      const a = a0 + ((a1 - a0) * k) / (n + 1);
      if (open(a, 0.05)) withMid.push(at(a, rimR));
    }
  }

  return { x: cx, z: cz, radius: r, fountainR, aisleR, entrances, stalls, benches, planters, lamps, poles: withMid, crates };
}

/** The square is for people: vehicles keep out of it (their routes stop at its edge and turn). */
export function marketKeepOut(layout: LayoutModel): Array<{ x: number; z: number; r: number }> {
  const m = planMarket(layout);
  return m ? [{ x: m.x, z: m.z, r: m.radius + 1.5 }] : [];
}

/** Solid parts of the market for the walker: stall frames (the counter and back), benches, planters and crates. */
export function marketFootprints(plan: MarketPlan | null): Array<{ x: number; z: number; hw: number; hd: number; rotationY: number; kind: "tree" }> {
  if (!plan) return [];
  return [
    ...plan.stalls.map((s) => ({ x: s.x, z: s.z, hw: STALL.w / 2, hd: STALL.d / 2, rotationY: s.rotationY, kind: "tree" as const })),
    ...plan.benches.map((b) => ({ x: b.x, z: b.z, hw: 1.1, hd: 0.5, rotationY: b.rotationY, kind: "tree" as const })),
    ...plan.planters.map((p) => ({ x: p.x, z: p.z, hw: 0.75, hd: 0.75, rotationY: 0, kind: "tree" as const })),
    ...plan.crates.map((c) => ({ x: c.x, z: c.z, hw: 1.2, hd: 0.7, rotationY: c.rotationY, kind: "tree" as const })),
    // A shopper waits at the counter, in front of the stall.
    ...plan.stalls
      .filter((s) => s.shopper)
      .map((s) => ({ x: s.x + Math.sin(s.rotationY) * (STALL.d / 2 + 1.25), z: s.z + Math.cos(s.rotationY) * (STALL.d / 2 + 1.25), hw: 1.0, hd: 0.45, rotationY: s.rotationY, kind: "tree" as const })),
  ];
}
