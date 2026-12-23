import { hash32 } from "@/lib/layout/random";
import type { Landmark, LayoutModel } from "@/types";
import { plazaRadius } from "./decor";
import type { Monument } from "./monumentPlan";
import { inSquareField, squaresOf, loopDistance, loopLengths, nearestAlong, outlinePart, plazaOutline, plazaShape, pointAlong, rayToLoop, segDist, sideStreets, type PlazaShape, type Pt } from "./plazaShape";
import { townStreets } from "./streetNetwork";
import { placeName } from "./addresses";

/**
 * The market square, planned like a real one (D-086), on the square's own shape (D-108): it fills the market's field, with rounded
 * corners of their own and bowed sides (`plazaShape`). The town square is the repository's root, so its market is where the
 * neighbourhoods trade: one stall per top-level folder, its name on the stall's sign, its goods chosen by what the folder is
 * (docs sell books, tests sell jars of remedies, examples sell fruit...) and how full the counter is by how many files it holds.
 *
 *   verge      a strip of lawn inside the footpath; trees and flower beds where a corner or a bowed side leaves room
 *   edge       stalls with their backs to the kerb, facing in, in rows that follow the edge between the ways in; none on a tight corner
 *   aisle      a clear walking loop in front of the counters (shoppers stand at the counters, townspeople stroll round)
 *   centre     open paving: a pale path from each way in to a round of pale stone with the fountain, benches and planters on it;
 *              between the paths, raised beds where there is room: a sculpture of the repository, trees with a bench, flower beds
 *
 * Ways in face the streets: one in the middle of each side a street runs past, and one where a street meets the field. Festoon-light
 * posts stand either side of each, and no vehicle drives in. All in world units, deterministic, pure.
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

export interface MarketGate {
  /** Where the way in crosses the kerb, and the outward normal there. */
  x: number;
  z: number;
  nx: number;
  nz: number;
  /** Half its width. */
  half: number;
  /** Angle from the square's middle (radians, atan2(z, x)). */
  angle: number;
}

export interface MarketIsland {
  x: number;
  z: number;
  r: number;
  /** A sculpture on its bed, a tree with flowers round it and a bench, or a bed of flowers. */
  kind: "sculpture" | "tree" | "flowers";
}

export interface MarketPlan {
  /** What the map calls it: "Market square", or a neighbourhood square's folder, e.g. "Utils Square" (D-111). */
  name: string;
  /** False for a neighbourhood square. */
  main: boolean;
  x: number;
  z: number;
  /** The square's size as a round square would have it (the decor's fountain follows it); the shape is `outline`. */
  radius: number;
  shape: PlazaShape;
  /** The kerb: the edge of the paving. */
  outline: Pt[];
  /** The loop the strolling townspeople walk, in front of the counters. */
  aisle: Pt[];
  fountainR: number;
  /** Radius of the round of pale stone the fountain and its benches stand on. */
  rosette: number;
  entrances: MarketGate[];
  /** Pale stone paths from each way in to the rosette: ends and half width. */
  paths: Array<{ x0: number; z0: number; x1: number; z1: number; half: number }>;
  islands: MarketIsland[];
  /** Sculptures on the islands (drawn like the crossroads monuments). */
  sculptures: Monument[];
  /** Planting on the lawn verge between the footpath and the kerb. */
  verge: Array<{ kind: "tree" | "bush" | "flowers"; x: number; z: number }>;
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

/** The aisle in front of the counters, and the paving kept clear between a bed and the next thing. */
const AISLE = 3.6;
const ISLAND_MIN = 2.0;
const ISLAND_MAX = 4.4;
const SCULPTURE_COLORS = ["#C9A25A", "#B8BFC6", "#7FB0A0", "#C98A6A"] as const;

const cache = new WeakMap<object, MarketPlan[]>();

/** Every square's plan (D-111): the market square first, then the neighbourhood squares. */
export function planMarkets(layout: LayoutModel): MarketPlan[] {
  const hit = cache.get(layout);
  if (hit) return hit;
  const plans = squaresOf(layout)
    .map((sq) => buildMarket(layout, sq))
    .filter((p): p is MarketPlan => !!p);
  cache.set(layout, plans);
  return plans;
}

/** The town's market square, the one in its heart. */
export const planMarket = (layout: LayoutModel): MarketPlan | null => planMarkets(layout)[0] ?? null;

/** The ways in, as places on the kerb: the middle of each side a street runs past, and where a street comes up to the field. */
function findGates(layout: LayoutModel, shape: PlazaShape, rim: Pt[], rimLen: ReturnType<typeof loopLengths>): MarketGate[] {
  const cx = shape.x;
  const cz = shape.z;
  const cand: Array<{ s: number; half: number }> = [];
  const perPart = rim.length / 4;
  const sideMid = (k: number) => Math.round(k * perPart + (perPart * 0.7) / 2);
  const widths = sideStreets(layout, cx, cz, shape.fieldHw, shape.fieldHd);
  const anyStreet = widths.some((w) => w > 0);
  for (let k = 0; k < 4; k++) {
    // The side facing the main street gets a wider way in; a side with no street a narrower one, for people coming over the lawn.
    cand.push({ s: rimLen.at[sideMid(k)], half: k === shape.front ? 3.6 : anyStreet && widths[k] === 0 ? 1.8 : GATE_HALF });
  }
  // A street coming up to the field (its end, or a junction on the street along the side): a way in facing it, off the corners.
  for (const road of townStreets(layout)) {
    if (road.kind === "bridge") continue;
    road.points.forEach((p, i) => {
      const dx = Math.abs(p.x - cx) - shape.fieldHw;
      const dz = Math.abs(p.z - cz) - shape.fieldHd;
      const gap = Math.max(dx, dz) - road.width / 2;
      if (gap < -1 || gap > 6) return;
      const s = nearestAlong(rim, rimLen, p.x, p.z);
      const idx = rimLen.at.findIndex((v, j) => v <= s && (j === rimLen.at.length - 1 || rimLen.at[j + 1] > s));
      const part = outlinePart(idx);
      // On a side, and not in its outer fifth (the corners are gardens).
      const within = idx % perPart;
      if (part.side < 0 || within < perPart * 0.7 * 0.2 || within > perPart * 0.7 * 0.8) return;
      const end = i === 0 || i === road.points.length - 1;
      cand.push({ s, half: end ? Math.min(4.5, Math.max(GATE_HALF, road.width / 2)) : GATE_HALF });
    });
  }
  // Ways in closer than a stall's width merge into one, the wider kept.
  cand.sort((p, q) => p.s - q.s || q.half - p.half);
  const merged: Array<{ s: number; half: number }> = [];
  for (const c of cand) {
    const near = merged.find((m) => {
      const d = Math.abs(m.s - c.s);
      return Math.min(d, rimLen.total - d) < m.half + c.half + STALL.w;
    });
    if (!near) merged.push({ ...c });
    else if (c.half > near.half) near.half = c.half;
  }
  return merged
    .sort((p, q) => p.s - q.s)
    .map((g) => {
      const p = pointAlong(rim, rimLen, g.s);
      return { x: p.x, z: p.z, nx: -p.nx, nz: -p.nz, half: g.half, angle: Math.atan2(p.z - cz, p.x - cx) };
    });
}

/** Do two rectangles (centre, rotationY, half width along local x, half depth along local z) overlap? Separating axes. */
export function boxesMeet(a: Pt, ra: number, b: Pt, rb: number, hw: number, hd: number): boolean {
  const axes = [ra, rb].flatMap((r) => [
    { x: Math.cos(r), z: -Math.sin(r) },
    { x: Math.sin(r), z: Math.cos(r) },
  ]);
  const corners = (p: Pt, r: number) => {
    const c = Math.cos(r);
    const sn = Math.sin(r);
    return [-1, 1].flatMap((lx) => [-1, 1].map((lz) => ({ x: p.x + lx * hw * c + lz * hd * sn, z: p.z - lx * hw * sn + lz * hd * c })));
  };
  const ca = corners(a, ra);
  const cb = corners(b, rb);
  return axes.every((ax) => {
    const pa = ca.map((p) => p.x * ax.x + p.z * ax.z);
    const pb = cb.map((p) => p.x * ax.x + p.z * ax.z);
    return Math.max(...pa) > Math.min(...pb) && Math.max(...pb) > Math.min(...pa);
  });
}

/** Free stretches of a closed loop of this length once the blocked intervals (which may wrap round) are taken out. */
export function freeRuns(total: number, blocked: Array<[number, number]>): Array<[number, number]> {
  if (blocked.length === 0) return [[0, total]];
  const iv = blocked.map(([a, b]) => {
    const s = ((a % total) + total) % total;
    return [s, s + (b - a)] as [number, number];
  });
  iv.sort((p, q) => p[0] - q[0]);
  const merged: Array<[number, number]> = [];
  for (const v of iv) {
    const last = merged[merged.length - 1];
    if (last && v[0] <= last[1]) last[1] = Math.max(last[1], v[1]);
    else merged.push([...v]);
  }
  const runs: Array<[number, number]> = [];
  for (let i = 0; i < merged.length; i++) {
    const end = merged[i][1];
    // The last block may run past the end of the loop onto the first.
    const next = i + 1 < merged.length ? merged[i + 1][0] : merged[0][0] + total;
    if (next > end + 1e-6) runs.push([end, next]);
  }
  return runs;
}

function buildMarket(layout: LayoutModel, square: Landmark): MarketPlan | null {
  const shape = plazaShape(layout, square);
  if (!shape) return null;
  const r = plazaRadius(layout, square);
  // A neighbourhood square (D-111) belongs to its folder: its stalls are that folder's, its statue is of that folder.
  const host = square.refId ? layout.districts.find((d) => d.folderId === square.refId) : undefined;
  const cx = square.x;
  const cz = square.z;
  const half = Math.min(shape.hw, shape.hd);
  // A neighbourhood square has a smaller fountain, so its benches still fit round it (D-111).
  const fountainR = (host ? Math.min(r * 0.3, 4) : Math.min(r * 0.4, 5)) / 2;
  const facingIn = (p: { nx: number; nz: number }) => Math.atan2(p.nx, p.nz);
  const facing = (x: number, z: number, tx = cx, tz = cz) => Math.atan2(tx - x, tz - z);
  const rim = plazaOutline(shape, 0);
  const rimLen = loopLengths(rim);
  const entrances = findGates(layout, shape, rim, rimLen);
  const hasStalls = half >= 9;

  // Stall slots along the stall line, between the ways in. A stall goes wherever its whole footprint stands inside the kerb, a gap on
  // from the last: straight sides fill in rows, a round corner takes stalls round its curve, a tight corner takes none.
  const line = plazaOutline(shape, BACK_GAP + STALL.d / 2);
  const lineLen = loopLengths(line);
  const blocked: Array<[number, number]> = [];
  for (const g of entrances) {
    const s = nearestAlong(line, lineLen, g.x, g.z);
    const reach = g.half + STALL.w / 2 + 0.6;
    blocked.push([s - reach, s + reach]);
  }
  const fits = (p: Pt & { nx: number; nz: number }) => {
    const rot = facingIn(p);
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    return [-1, 1].every((lx) => [-1, 1].every((lz) => loopDistance(rim, p.x + (lx * STALL.w * c) / 2 + (lz * STALL.d * sn) / 2, p.z - (lx * STALL.w * sn) / 2 + (lz * STALL.d * c) / 2) < -0.15));
  };
  const slots: Array<Pt & { nx: number; nz: number }> = [];
  // Stalls round a curve turn towards each other: their footprints, a gap apart, must not meet.
  const clearOf = (p: Pt & { nx: number; nz: number }, list: ReadonlyArray<Pt & { nx: number; nz: number }>) =>
    list.every((q) => !boxesMeet(p, facingIn(p), q, facingIn(q), STALL.w / 2 + STALL_GAP / 2, STALL.d / 2 + 0.2));
  if (hasStalls) {
    for (const [a, b] of freeRuns(lineLen.total, blocked)) {
      const placed: number[] = [];
      for (let u = a + STALL.w / 2; u <= b - STALL.w / 2 + 1e-6; u += 0.5) {
        if (placed.length && u - placed[placed.length - 1] < STALL.w + STALL_GAP) continue;
        const p = pointAlong(line, lineLen, u);
        if (fits(p) && clearOf(p, [...slots, ...placed.map((v) => pointAlong(line, lineLen, v))])) placed.push(u);
      }
      // The row centred in its stretch where it still fits so.
      const spare = placed.length ? (b - STALL.w / 2 - placed[placed.length - 1]) / 2 : 0;
      const row = placed.map((u) => pointAlong(line, lineLen, u + spare));
      const ok = row.every((p, i) => fits(p) && clearOf(p, [...slots, ...row.filter((_, j) => j !== i)]));
      slots.push(...(ok ? row : placed.map((u) => pointAlong(line, lineLen, u))));
    }
  }

  // One stall per top-level folder, the biggest first, as many as there are slots; spread over the slots so the rows fill evenly. A
  // neighbourhood square's stalls are its folder's own sub-folders, topped up with its folder's own files when it has few.
  const lots = layout.lots;
  const under = (d: { folderId: string }) => lots.filter((l) => l.fileId.startsWith(d.folderId)).length;
  const folders: Array<{ d: { folderId: string; path: string; label: string }; files: number }> = (
    host ? layout.districts.filter((d) => d.level === host.level + 1 && d.path.startsWith(host.path ? `${host.path}/` : "")) : layout.districts.filter((d) => d.level === 1)
  )
    .map((d) => ({ d, files: under(d) }))
    .sort((p, q) => q.files - p.files || (p.d.path < q.d.path ? -1 : 1));
  // Too few sub-folders: their sub-folders too, a level at a time, the biggest first.
  for (let level = (host?.level ?? 0) + 2; host && folders.length < 4 && level <= host.level + 3; level++) {
    const deeper = layout.districts
      .filter((d) => d.level === level && d.path.startsWith(host.path ? `${host.path}/` : ""))
      .map((d) => ({ d, files: under(d) }))
      .sort((p, q) => q.files - p.files || (p.d.path < q.d.path ? -1 : 1));
    folders.push(...deeper.slice(0, 4 - folders.length));
  }
  if (host && folders.length < 4) {
    // Then its biggest files: its own first, then any further down.
    const own = lots
      // Real files only: a collection (many small files as one building) has no name of its own to put on a sign.
      .filter((l) => l.fileId.startsWith(host.folderId) && !l.fileId.endsWith("/"))
      .sort((p, q) => Number(q.folderId === host.folderId) - Number(p.folderId === host.folderId) || q.height - p.height || (p.fileId < q.fileId ? -1 : 1))
      .slice(0, 4 - folders.length);
    for (const l of own) {
      const path = l.fileId.slice(l.fileId.lastIndexOf(":") + 1);
      folders.push({ d: { folderId: l.fileId, path, label: last(path) }, files: 1 });
    }
  }
  const take = Math.min(folders.length, slots.length);
  const chosen = folders.slice(0, take).sort((p, q) => (p.d.path < q.d.path ? -1 : 1));
  const usedIdx = Array.from({ length: take }, (_, k) => Math.floor(((k + 0.5) * slots.length) / take));
  const stalls: MarketStall[] = chosen.map(({ d, files }, k) => {
    const p = slots[usedIdx[k]];
    const h = hash32(`${d.folderId}#stall`);
    return {
      folderId: d.folderId,
      label: d.label || last(d.path) || d.path,
      trade: tradeFor(d.path),
      x: p.x,
      z: p.z,
      rotationY: facingIn(p),
      awning: AWNINGS[k % AWNINGS.length],
      fill: files >= 40 ? 3 : files >= 10 ? 2 : 1,
      seller: { shirt: SHIRTS[h % SHIRTS.length], hat: HATS[(h >>> 4) % HATS.length], hair: HAIR[(h >>> 8) % HAIR.length] },
      shopper: (h >>> 12) % 3 === 0 ? null : { shirt: SHIRTS[(h >>> 14) % SHIRTS.length], hat: HATS[(h >>> 18) % HATS.length], hair: HAIR[(h >>> 22) % HAIR.length] },
    };
  });

  // Slots with no stall: stacked crates and flower tubs in turn, against the kerb, so the row still reads as the market's edge.
  const crates: MarketPlan["crates"] = [];
  const planters: MarketPlan["planters"] = [];
  slots.forEach((p, i) => {
    if (usedIdx.includes(i)) return;
    const back = { x: p.x - p.nx * (STALL.d / 2 - 1.2), z: p.z - p.nz * (STALL.d / 2 - 1.2) };
    if (i % 2 === 0) crates.push({ ...back, rotationY: facingIn(p) });
    else planters.push(back);
  });

  // The open middle: everything inside the aisle.
  const inner = plazaOutline(shape, hasStalls ? BACK_GAP + STALL.d + AISLE : 2.5);
  // The strolling loop keeps clear of the shoppers at the counters (they stand 1.7 out from a stall's front).
  const aisle = plazaOutline(shape, hasStalls ? BACK_GAP + STALL.d + 2.5 : 1.5).filter((_, i) => i % 4 === 0);
  // A shopper waits at the counter only where that leaves the loop clear: on a tight curve the counter turns in towards the loop.
  for (const st of stalls) {
    if (!st.shopper) continue;
    const sx = st.x + Math.sin(st.rotationY) * (STALL.d / 2 + 1.25);
    const sz = st.z + Math.cos(st.rotationY) * (STALL.d / 2 + 1.25);
    const c = Math.cos(st.rotationY);
    const sn = Math.sin(st.rotationY);
    const blocks = aisle.some((a, k) => {
      const b = aisle[(k + 1) % aisle.length];
      return [0, 0.25, 0.5, 0.75].some((t) => {
        const dx = a.x + (b.x - a.x) * t - sx;
        const dz = a.z + (b.z - a.z) * t - sz;
        return Math.abs(dx * c - dz * sn) < 1.0 + 0.8 && Math.abs(dx * sn + dz * c) < 0.45 + 0.8;
      });
    });
    if (blocks) st.shopper = null;
  }
  const innerReach = Math.min(...Array.from({ length: 16 }, (_, i) => rayToLoop(inner, cx, cz, Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8))));
  const benches: MarketPlan["benches"] = [];
  const lamps: MarketPlan["lamps"] = [];
  const seatR = fountainR + (host ? 2.8 : 3.2);
  const seated = innerReach >= seatR + 0.7;
  const rosette = seated ? seatR + 1.9 : fountainR + 1.4;
  if (seated) {
    // Four benches on the diagonals facing the fountain, a planter on each axis between them, a lamp behind each bench.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const b = { x: cx + Math.cos(a) * seatR, z: cz + Math.sin(a) * seatR };
      benches.push({ ...b, rotationY: facing(b.x, b.z) });
      planters.push({ x: cx + Math.cos(a + Math.PI / 4) * (seatR + 0.4), z: cz + Math.sin(a + Math.PI / 4) * (seatR + 0.4) });
      lamps.push({ x: cx + Math.cos(a) * (seatR + 1.6), z: cz + Math.sin(a) * (seatR + 1.6) });
    }
  }

  // A pale path from each way in, across the verge from the footpath, to the rosette.
  const paths: MarketPlan["paths"] = entrances.map((g) => {
    const dx = cx - g.x;
    const dz = cz - g.z;
    const d = Math.hypot(dx, dz) || 1;
    // Out to the field's edge (the footpath), along the way in's normal.
    const toEdge = Math.max(0, Math.min(shape.fieldHw - Math.abs(g.x - cx), shape.fieldHd - Math.abs(g.z - cz)) / Math.max(Math.abs(g.nx), Math.abs(g.nz), 0.5));
    return { x0: g.x + g.nx * (toEdge + 0.3), z0: g.z + g.nz * (toEdge + 0.3), x1: cx - (dx / d) * (rosette - 0.3), z1: cz - (dz / d) * (rosette - 0.3), half: Math.min(g.half, 2.2) };
  });
  const clearOfPaths = (x: number, z: number, rr: number) => paths.every((p) => segDist(x, z, { x: p.x0, z: p.z0 }, { x: p.x1, z: p.z1 }) >= rr + p.half + 0.8);

  // Raised beds between the paths, where the middle has room: the roomiest first, up to six.
  const room: Array<{ x: number; z: number; r: number; a: number }> = [];
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16;
    const reach = rayToLoop(inner, cx, cz, Math.cos(a), Math.sin(a));
    const span = reach - rosette - 1.0;
    if (span < ISLAND_MIN * 2) continue;
    const rr = Math.min(ISLAND_MAX, span / 2);
    const d = rosette + 0.6 + rr;
    const x = cx + Math.cos(a) * d;
    const z = cz + Math.sin(a) * d;
    if (loopDistance(inner, x, z) > -rr) continue;
    if (!clearOfPaths(x, z, rr)) continue;
    room.push({ x, z, r: rr, a });
  }
  room.sort((p, q) => q.r - p.r || p.a - q.a);
  const beds: Array<{ x: number; z: number; r: number; a: number }> = [];
  for (const c of room) {
    if (beds.length >= 6) break;
    if (beds.some((b) => Math.hypot(b.x - c.x, b.z - c.z) < b.r + c.r + 1.6)) continue;
    beds.push(c);
  }
  // The sculpture of the repository stands on the bed nearest the way in from the main street, facing it; then trees and flowers in turn.
  const mainGate = entrances.reduce<MarketGate | null>((best, g) => (!best || g.half > best.half ? g : best), null);
  const sculptBed = beds.filter((b) => b.r >= 2.7).sort((p, q) => (mainGate ? Math.hypot(p.x - mainGate.x, p.z - mainGate.z) - Math.hypot(q.x - mainGate.x, q.z - mainGate.z) : 0))[0];
  const repoName = host ? host.label || last(host.path) : last(layout.repoId.split("@")[0]) || layout.repoId;
  const sculptures: Monument[] = [];
  let k = 0;
  const islands: MarketIsland[] = beds.map((b) => {
    if (b === sculptBed) {
      const to = mainGate ?? { x: cx, z: cz };
      sculptures.push({ id: `${square.id}#sculpture`, folderId: "", label: repoName, kind: "statue", x: b.x, z: b.z, rotationY: facing(b.x, b.z, to.x, to.z), color: SCULPTURE_COLORS[hash32(`${square.id}#bronze`) % SCULPTURE_COLORS.length] });
      return { x: b.x, z: b.z, r: b.r, kind: "sculpture" as const };
    }
    // Trees and flower beds take turns among the beds big enough for a tree.
    const kind = b.r >= 3 && k++ % 2 === 0 ? ("tree" as const) : ("flowers" as const);
    if (kind === "tree") {
      // A bench on the fountain side of the bed, its back to the tree, and a lamp beside it.
      const ux = (cx - b.x) / (Math.hypot(cx - b.x, cz - b.z) || 1);
      const uz = (cz - b.z) / (Math.hypot(cx - b.x, cz - b.z) || 1);
      const bx = b.x + ux * (b.r + 0.7);
      const bz = b.z + uz * (b.r + 0.7);
      benches.push({ x: bx, z: bz, rotationY: facing(bx, bz) });
      lamps.push({ x: bx - uz * 1.9, z: bz + ux * 1.9 });
    }
    return { x: b.x, z: b.z, r: b.r, kind };
  });

  // The verge: a tree in each field corner a round corner leaves roomy, shrubs beside it; flower beds along a side bowed in.
  const verge: MarketPlan["verge"] = [];
  const nearGate = (x: number, z: number, pad: number) => paths.some((p) => segDist(x, z, { x: p.x0, z: p.z0 }, { x: p.x1, z: p.z1 }) < p.half + pad);
  const toFieldEdge = (x: number, z: number) => Math.min(shape.fieldHw - Math.abs(x - cx), shape.fieldHd - Math.abs(z - cz));
  const corners = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ] as const;
  corners.forEach(([sx, sz], c) => {
    const fx = cx + sx * shape.fieldHw;
    const fz = cz + sz * shape.fieldHd;
    const m = rim[Math.round(c * (rim.length / 4) + (rim.length / 4) * 0.85)];
    const gap = Math.hypot(m.x - fx, m.z - fz);
    if (gap >= 4.6) {
      verge.push({ kind: "tree", x: fx + (m.x - fx) * 0.5, z: fz + (m.z - fz) * 0.5 });
      for (const t of [0.74, 0.96]) {
        const q = rim[Math.round(c * (rim.length / 4) + (rim.length / 4) * t) % rim.length];
        // A shrub just outside the kerb, towards the field's corner, where the verge is wide enough.
        const p = { x: q.x + (fx - m.x) * 0.18, z: q.z + (fz - m.z) * 0.18 };
        if (toFieldEdge(p.x, p.z) >= 1.2 && loopDistance(rim, p.x, p.z) > 0.9 && !nearGate(p.x, p.z, 1.4)) verge.push({ kind: "bush", ...p });
      }
    } else if (gap >= 2.6) verge.push({ kind: "flowers", x: fx + (m.x - fx) * 0.5, z: fz + (m.z - fz) * 0.5 });
  });
  shape.bows.forEach((b, side) => {
    if (b.arch > -1.6) return;
    const base = side * (rim.length / 4);
    for (const t of [0.3, 0.5, 0.7]) {
      const q = rim[Math.round(base + rim.length / 4 * 0.7 * t)];
      const n = [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ][side];
      const depth = toFieldEdge(q.x, q.z);
      if (depth < 1.9) continue;
      const p = { x: q.x + n[0] * depth * 0.5, z: q.z + n[1] * depth * 0.5 };
      if (!nearGate(p.x, p.z, 1.4)) verge.push({ kind: "flowers", ...p });
    }
  });

  // Festoon posts: either side of each way in on the kerb, and along long stretches between, so strings never cut across the square.
  const postLine = plazaOutline(shape, 0.35);
  const postLen = loopLengths(postLine);
  const at: number[] = [];
  if (entrances.length) {
    for (const g of entrances) {
      const s = nearestAlong(postLine, postLen, g.x, g.z);
      at.push(s - g.half - 0.6, s + g.half + 0.6);
    }
  } else for (let i = 0; i < 6; i++) at.push((i / 6) * postLen.total);
  const sorted = at.map((s) => ((s % postLen.total) + postLen.total) % postLen.total).sort((p, q) => p - q);
  const gateAt = entrances.map((g) => ({ s: nearestAlong(postLine, postLen, g.x, g.z), half: g.half }));
  const openAt = (s: number) => gateAt.every((g) => Math.min(Math.abs(g.s - s), postLen.total - Math.abs(g.s - s)) > g.half + 0.3);
  const poles: MarketPlan["poles"] = [];
  for (let i = 0; i < sorted.length; i++) {
    const s0 = sorted[i];
    const s1 = i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + postLen.total;
    const p = pointAlong(postLine, postLen, s0);
    poles.push({ x: p.x, z: p.z });
    const n = Math.floor((s1 - s0) / 14);
    for (let j = 1; j <= n; j++) {
      const s = s0 + ((s1 - s0) * j) / (n + 1);
      if (openAt(s)) {
        const q = pointAlong(postLine, postLen, s);
        poles.push({ x: q.x, z: q.z });
      }
    }
  }

  return { name: host ? `${placeName(host.label || last(host.path)) || host.label} Square` : "Market square", main: !host, x: cx, z: cz, radius: r, shape, outline: rim, aisle, fountainR, rosette, entrances, paths, islands, sculptures, verge, stalls, benches, planters, lamps, poles, crates };
}

/** True where a disc of radius r reaches into the square's field: the market keeps it all, verge included. */
export const inMarket = (layout: LayoutModel, x: number, z: number, r: number): boolean => inSquareField(layout, x, z, r);

/** The square is for people: a keep-out disc inside its field. The field's corners are kept by `inMarket`, which callers add. */
export function marketKeepOut(layout: LayoutModel): Array<{ x: number; z: number; r: number }> {
  return planMarkets(layout).map((m) => ({ x: m.x, z: m.z, r: Math.min(m.shape.fieldHw, m.shape.fieldHd) }));
}

/** Solid parts of the market for the walker: stall frames (the counter and back), benches, planters and crates. */
export function marketFootprints(plan: MarketPlan | null): Array<{ x: number; z: number; hw: number; hd: number; rotationY: number; kind: "tree" }> {
  if (!plan) return [];
  return [
    ...plan.stalls.map((s) => ({ x: s.x, z: s.z, hw: STALL.w / 2, hd: STALL.d / 2, rotationY: s.rotationY, kind: "tree" as const })),
    ...plan.benches.map((b) => ({ x: b.x, z: b.z, hw: 1.1, hd: 0.5, rotationY: b.rotationY, kind: "tree" as const })),
    ...plan.planters.map((p) => ({ x: p.x, z: p.z, hw: 0.75, hd: 0.75, rotationY: 0, kind: "tree" as const })),
    ...plan.crates.map((c) => ({ x: c.x, z: c.z, hw: 1.2, hd: 0.7, rotationY: c.rotationY, kind: "tree" as const })),
    // A sculpture's bed, and a tree's trunk in the middle of its bed.
    ...plan.sculptures.map((m) => ({ x: m.x, z: m.z, hw: 2.3 * 0.85, hd: 2.3 * 0.85, rotationY: m.rotationY, kind: "tree" as const })),
    ...plan.islands.filter((i) => i.kind === "tree").map((i) => ({ x: i.x, z: i.z, hw: 0.6, hd: 0.6, rotationY: 0, kind: "tree" as const })),
    ...plan.verge.filter((v) => v.kind === "tree").map((v) => ({ x: v.x, z: v.z, hw: 0.6, hd: 0.6, rotationY: 0, kind: "tree" as const })),
    // A shopper waits at the counter, in front of the stall.
    ...plan.stalls
      .filter((s) => s.shopper)
      .map((s) => ({ x: s.x + Math.sin(s.rotationY) * (STALL.d / 2 + 1.25), z: s.z + Math.cos(s.rotationY) * (STALL.d / 2 + 1.25), hw: 1.0, hd: 0.45, rotationY: s.rotationY, kind: "tree" as const })),
  ];
}
