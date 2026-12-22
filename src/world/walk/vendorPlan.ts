import { hash32 } from "@/lib/layout/random";
import { circleDiscs, planTurningCircles } from "../turningCircles";
import type { LayoutModel } from "@/types";
import { planMarket, tradeFor, type Trade } from "../marketPlan";
import { planIsland, isOnIsland } from "../island";
import { planJunctions, poleKeepOut } from "../junctionPlan";
import { monumentKeepOut, planMonuments } from "../monumentPlan";
import { RING_WIDTH, townStreets } from "../streetNetwork";
import { allProps, meadowsFor, planWindmill, propKeepOut } from "./propPlan";

/**
 * Street vendors in every neighbourhood (D-087), so trade is not only in the market: a kiosk selling what its folder makes, an ice-cream
 * cart, a flower barrow. Each belongs to a folder: it stands on that folder's own street (or, for a small folder without one, a street
 * along its edge), on the verge just beyond the footpath on the folder's side, faces the street, and carries the folder's name (D-088).
 *
 *   every folder with files     one: a kiosk of its trade (see `tradeFor`), or a treat cart if its files are all in subfolders
 *   per 6 files of its own      one more (up to 6), in turn ice-cream cart / flower barrow / kiosk
 *   big top-level folder        a treat cart on its street as well
 *
 * The town's total grows with the repo's file count (`vendorCap`). Spots keep clear of houses, junctions, the market, paddocks, every
 * scenery prop, the traffic lights, the monuments and each other (`VENDOR_GAP`).
 *
 * The ring road (D-089) is lined with stalls and shows on its outer verge, one every `RING_STEP` of its length (so a bigger town has a
 * longer ring and more of them): kiosks, treat carts and three shows, a puppet theatre, street musicians and a juggler, each with a few
 * people watching. Each belongs to the top-level colony it stands beside and carries its name.
 */

export type StallKind = "kiosk" | "icecream" | "flowercart";
export type ShowKind = "puppets" | "music" | "juggler";
export type VendorKind = StallKind | ShowKind;

export const isShow = (k: VendorKind): k is ShowKind => k === "puppets" || k === "music" || k === "juggler";

export interface Vendor {
  id: string;
  folderId: string;
  label: string;
  kind: VendorKind;
  trade: Trade;
  x: number;
  z: number;
  /** Front (+z) faces the street. */
  rotationY: number;
  /** Colour of the awning, umbrella or cart body. */
  color: string;
  seller: { shirt: string; hat: string; hair: string };
  shopper: { shirt: string; hat: string; hair: string } | null;
  /** A show's audience, standing in an arc in front of it (empty for a stall). */
  crowd: Array<{ shirt: string; hat: string; hair: string }>;
}

/** Size of each kind, world units (width along the street, depth across it). */
export const VENDOR_SIZE: Record<VendorKind, { w: number; d: number }> = {
  kiosk: { w: 3.4, d: 2.0 },
  icecream: { w: 2.8, d: 1.6 },
  flowercart: { w: 3.0, d: 2.0 },
  puppets: { w: 3.0, d: 1.8 },
  music: { w: 3.2, d: 1.6 },
  juggler: { w: 2.6, d: 2.2 },
};

/** Ring-road spots: one every this many units of its length, up to a cap per tier. */
export const RING_STEP = 44;
/** Houses per ring-road stall or show. */
export const RING_HOUSES = 10;
export const ringCap = (budget: number): number => (budget >= 6000 ? 50 : budget >= 3000 ? 34 : budget > 0 ? 10 : 0);
/** How far in front of a show its audience stands (local +z, from the show's centre). */
const CROWD_Z = 1.5;

const COLORS = ["#FF8FB5", "#8FD3FF", "#B9F08A", "#FFD36B", "#C9A8FF", "#FF9A6B", "#7FE0C8"] as const;
const SHIRTS = ["#E0602C", "#3A7BD5", "#2BAE8E", "#9A4FBF", "#E8B53A", "#D9466E", "#5C8A3A", "#F2F2F2"] as const;
const HATS = ["#F2E6C9", "#2F4A7A", "#B8402C", "#3B2A20", "#FFD36B", "#1FB5A8", "#FFFFFF"] as const;
const HAIR = ["#4B3524", "#2A1D14", "#8A5A2B", "#C98A3A", "#1E1E1E"] as const;

/**
 * How many vendors a town gets: grows with the repo (a share of its file count), within a floor and a ceiling per quality tier,
 * so a small repo still has a lively street and a huge one stays affordable (all vendors are one draw call).
 */
export function vendorCap(budget: number, files: number): number {
  if (budget <= 0) return 0;
  const [share, floor, ceil] = budget >= 6000 ? [0.3, 20, 160] : budget >= 3000 ? [0.22, 14, 150] : [0.1, 6, 40];
  return Math.round(Math.min(ceil, Math.max(floor, files * share)));
}

/** Minimum distance between two vendors. */
export const VENDOR_GAP = 11;

function insideLot(l: LayoutModel["lots"][number], x: number, z: number, pad: number): boolean {
  const dx = x - l.x;
  const dz = z - l.z;
  const reach = (l.width + l.length) / 2 + pad;
  if (Math.abs(dx) > reach || Math.abs(dz) > reach) return false;
  const c = Math.cos(l.rotationY);
  const s = Math.sin(l.rotationY);
  return Math.abs(dx * c - dz * s) < l.width / 2 + pad && Math.abs(dx * s + dz * c) < l.length / 2 + pad;
}

const segDist = (x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) => {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - (a.x + ex * t), z - (a.z + ez * t));
};

const cache = new WeakMap<LayoutModel, Map<number, Vendor[]>>();

export function planVendors(layout: LayoutModel, budget: number): Vendor[] {
  const per = cache.get(layout) ?? cache.set(layout, new Map()).get(layout)!;
  const hit = per.get(budget);
  if (hit) return hit;
  const out = buildVendors(layout, budget);
  per.set(budget, out);
  return out;
}

function buildVendors(layout: LayoutModel, budget: number): Vendor[] {
  const cap = vendorCap(budget, layout.lots.length);
  if (cap === 0) return [];
  const junctions = planJunctions(layout);
  // Turning circles are paving, not verge (D-095).
  const props = propKeepOut(allProps(layout, budget), [...poleKeepOut(junctions), ...monumentKeepOut(planMonuments(layout, budget)), ...circleDiscs(planTurningCircles(layout))]);
  const market = planMarket(layout);
  const meadows = meadowsFor(layout, budget);
  // Spots are laid out along the layout's own (straight) streets; they must then clear the streets as walked and drawn, carried-on
  // ends and the ring included, so no stand lands on one.
  const streets = layout.roads.filter((r) => r.kind === "street");
  const walked = townStreets(layout).filter((r) => r.kind === "street");
  const out: Vendor[] = [];

  // Every folder's wish list, biggest folders first so a tight cap keeps the busiest neighbourhoods.
  const wishes: Array<{ d: LayoutModel["districts"][number]; kinds: VendorKind[]; own: number }> = [];
  // `own` below is the folder's total file count (sorting key).
  // File ids sorted, so a folder's files are one run of them (found by binary search) instead of a scan of every lot per folder.
  const ids = layout.lots.map((l) => l.fileId).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const firstAtLeast = (key: string) => {
    let lo = 0;
    let hi = ids.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ids[mid] < key) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  for (const d of layout.districts) {
    if (d.level < 1) continue;
    let own = 0;
    let total = 0;
    for (let i = firstAtLeast(d.folderId); i < ids.length && ids[i].startsWith(d.folderId); i++) {
      total++;
      if (!ids[i].slice(d.folderId.length).includes("/")) own++;
    }
    const trade = tradeFor(d.path);
    if (total === 0) continue;
    const kinds: VendorKind[] = [];
    const treat: VendorKind = trade === "flowers" || hash32(`${d.folderId}#treat`) % 2 === 0 ? "icecream" : "flowercart";
    const other: VendorKind = treat === "icecream" ? "flowercart" : "icecream";
    const primary: VendorKind = own >= 1 ? (trade === "flowers" ? "flowercart" : "kiosk") : treat;
    // Every colony has one; then one more for every 6 files of its own (up to 6), plus a treat cart on a big top-level street.
    const n = Math.min(6, 1 + Math.floor(own / 6) + (d.level === 1 && total >= 30 ? 1 : 0));
    const cycle: VendorKind[] = [primary, primary === treat ? "kiosk" : treat, "kiosk", other, "kiosk", treat];
    for (let k = 0; k < n; k++) kinds.push(cycle[k]);
    wishes.push({ d, kinds, own: total });
  }
  wishes.sort((p, q) => q.own - p.own || (p.d.path < q.d.path ? -1 : 1));

  // Every colony gets its first vendor before any gets a second, except that the top-level folders' extras (their treat carts) interleave
  // with the first round, so a capped town still has carts as well as kiosks. The other extras follow, interleaved the same way.
  // What each folder's vendors are measured against, worked out once per folder rather than once per vendor tried.
  const scope = new Map<string, FolderScope>();
  const queue = wishes.flatMap(({ d, kinds }, rank) =>
    kinds.map((kind, round) => ({ d, kind, round, p: round === 0 || d.level === 1 ? rank + round * 5 : wishes.length + rank + round * 5 })),
  );
  queue.sort((x, y) => x.p - y.p || x.round - y.round);
  for (const { d, kind, round } of queue) {
    if (out.length >= cap) break;
    const v = place(layout, d, kind, round, streets, walked, props, market, meadows, out, scope);
    if (v) out.push(v);
  }
  out.push(...ringVendors(layout, budget, props, meadows, out));
  return out;
}

const looks = (h: number, k: number) => ({ shirt: SHIRTS[(h >>> k) % SHIRTS.length], hat: HATS[(h >>> (k + 3)) % HATS.length], hair: HAIR[(h >>> (k + 6)) % HAIR.length] });

/** Stalls and shows along the outside of the ring road, each beside (and named after) the top-level colony nearest to it. */
function ringVendors(layout: LayoutModel, budget: number, props: (x: number, z: number, r: number) => boolean, meadows: ReturnType<typeof meadowsFor>, taken: readonly Vendor[]): Vendor[] {
  const all = townStreets(layout);
  const ring = all.find((r) => r.id === "ring-road");
  const tops = layout.districts.filter((d) => d.level === 1);
  if (!ring || tops.length === 0) return [];
  const island = planIsland(layout.bounds, 0);
  const mill = planWindmill(layout, island);
  const streets = all.filter((r) => r.kind === "street" && r !== ring);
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
  const cycle: VendorKind[] = ["kiosk", "puppets", "icecream", "music", "flowercart", "juggler", "kiosk", "icecream"];
  const cap = ringCap(budget);
  const out: Vendor[] = [];
  // Evenly all the way round: one every RING_STEP, or wider apart when the tier's cap is lower than that would give.
  // And no more than the town can keep busy: one for every RING_HOUSES houses, at least two (D-096).
  const n = Math.min(cap, Math.floor(length / RING_STEP), Math.max(2, Math.ceil(layout.lots.length / RING_HOUSES)));
  const step = length / Math.max(1, n);
  const start = (hash32(`${layout.repoId}#ring`) % 1000) / 1000;
  for (let k = 0; k < n; k++) {
    const kind = cycle[k % cycle.length];
    const size = VENDOR_SIZE[kind];
    const reach = Math.hypot(size.w, size.d) / 2;
    // A show stands further back, so its audience has room between it and the road.
    const back = RING_WIDTH / 2 + 0.6 + size.d / 2 + (isShow(kind) ? CROWD_Z + 1.2 : 0);
    // Try the planned spot and, if it is taken, a little along the road either way.
    for (const nudge of [0, 4, -4, 8, -8]) {
      const p = at((((k + start) * step + nudge) % length + length) % length);
      // Outward: the side of the road away from the town centre.
      let nx = -p.tz;
      let nz = p.tx;
      if (nx * p.x + nz * p.z < 0) {
        nx = -nx;
        nz = -nz;
      }
      const x = p.x + nx * back;
      const z = p.z + nz * back;
      const far = { x: x + nx * (size.d / 2 + 1.5), z: z + nz * (size.d / 2 + 1.5) };
      if (!isOnIsland(island, far.x, far.z) || !isOnIsland(island, x + p.tx * (size.w / 2 + 1), z + p.tz * (size.w / 2 + 1)) || !isOnIsland(island, x - p.tx * (size.w / 2 + 1), z - p.tz * (size.w / 2 + 1))) continue;
      if (mill && Math.hypot(x - mill.x, z - mill.z) < mill.scale * 1.6 + reach + 2) continue;
      if ([...taken, ...out].some((v) => Math.hypot(v.x - x, v.z - z) < VENDOR_GAP)) continue;
      if (meadows.some((m) => Math.hypot(x - m.x, z - m.z) < 18)) continue;
      if (layout.lots.some((l) => insideLot(l, x, z, reach + 0.6))) continue;
      if (props(x, z, reach + 1)) continue;
      // Clear of the streets that come out to the ring (and their footpaths), audience included.
      const cx = x - nx * (size.d / 2 + CROWD_Z);
      const cz = z - nz * (size.d / 2 + CROWD_Z);
      if (streets.some((r) => r.points.some((q, i) => i > 0 && (segDist(x, z, r.points[i - 1], q) < r.width / 2 + reach + 0.5 || segDist(cx, cz, r.points[i - 1], q) < r.width / 2 + 2.5)))) continue;
      // The colony it belongs to: the nearest top-level folder's rectangle.
      const d = tops.reduce((best, o) => (rectDist(o, x, z) < rectDist(best, x, z) ? o : best));
      const h = hash32(`${d.folderId}#ring${k}`);
      out.push({
        id: `ring-road#vendor${k}`,
        folderId: d.folderId,
        label: d.label,
        kind,
        trade: tradeFor(d.path),
        x,
        z,
        rotationY: Math.atan2(-nx, -nz),
        color: COLORS[(h >>> 2) % COLORS.length],
        seller: kind === "icecream" ? { shirt: "#FFFFFF", hat: "#FFFFFF", hair: HAIR[h % HAIR.length] } : looks(h, 4),
        shopper: !isShow(kind) && (h >>> 20) % 3 === 0 ? looks(h, 11) : null,
        crowd: isShow(kind) ? Array.from({ length: 2 + ((h >>> 9) % 2) }, (_, i) => looks(hash32(`${h}:${i}`), 2)) : [],
      });
      break;
    }
  }
  return out;
}

const rectDist = (d: LayoutModel["districts"][number], x: number, z: number) => Math.hypot(Math.max(Math.abs(x - d.x) - d.width / 2, 0), Math.max(Math.abs(z - d.z) - d.length / 2, 0));

/**
 * Where a show's audience stands: on an arc round its front, half to each side, with a gap in the middle so the show can be seen from
 * the road. In the show's local frame (angle 0 is straight ahead, +z), turned to the world.
 */
export function crowdSpots(v: Vendor): Array<{ x: number; z: number }> {
  const c = Math.cos(v.rotationY);
  const s = Math.sin(v.rotationY);
  const r = VENDOR_SIZE[v.kind].d / 2 + CROWD_Z;
  return v.crowd.map((_, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const k = Math.floor(i / 2);
    const a = side * (0.62 + k * 0.42);
    const lx = Math.sin(a) * (r + 0.6);
    const lz = Math.cos(a) * r + 0.3;
    return { x: v.x + lx * c + lz * s, z: v.z - lx * s + lz * c };
  });
}

interface FolderScope {
  mine: LayoutModel["roads"];
  own: LayoutModel["roads"];
  lots: LayoutModel["lots"];
  others: LayoutModel["roads"];
}

function folderScope(layout: LayoutModel, d: LayoutModel["districts"][number], streets: LayoutModel["roads"], walked: LayoutModel["roads"]): FolderScope {
  // Its own streets first; a small folder without one uses the streets along its edge.
  const mine = streets.filter((r) => r.id.startsWith(d.folderId + "#street-"));
  const hw = d.width / 2;
  const hl = d.length / 2;
  const edge = streets.filter((r) => {
    if (mine.includes(r)) return false;
    const a = r.points[0];
    const b = r.points[r.points.length - 1];
    // Closest approach of the street to the folder's rectangle.
    for (let k = 0; k <= 20; k++) {
      const x = a.x + ((b.x - a.x) * k) / 20;
      const z = a.z + ((b.z - a.z) * k) / 20;
      if (Math.max(Math.abs(x - d.x) - hw, 0) ** 2 + Math.max(Math.abs(z - d.z) - hl, 0) ** 2 < (r.width / 2 + 2) ** 2) return true;
    }
    return false;
  });
  const own = [...mine, ...edge];
  // Every spot is within a street's width of the folder's rectangle, so only nearby lots and streets can block it.
  const near = (x: number, z: number, pad: number) => Math.abs(x - d.x) < hw + pad && Math.abs(z - d.z) < hl + pad;
  const lots = layout.lots.filter((l) => near(l.x, l.z, 40));
  const others = walked.filter((r) => r.points.some((p, i) => {
    if (i === 0) return false;
    const q = r.points[i - 1];
    return Math.min(p.x, q.x) < d.x + hw + 30 && Math.max(p.x, q.x) > d.x - hw - 30 && Math.min(p.z, q.z) < d.z + hl + 30 && Math.max(p.z, q.z) > d.z - hl - 30;
  }));
  return { mine, own, lots, others };
}

function place(
  layout: LayoutModel,
  d: LayoutModel["districts"][number],
  kind: VendorKind,
  round: number,
  streets: LayoutModel["roads"],
  walked: LayoutModel["roads"],
  props: (x: number, z: number, r: number) => boolean,
  market: ReturnType<typeof planMarket>,
  meadows: ReturnType<typeof meadowsFor>,
  taken: readonly Vendor[],
  scope: Map<string, FolderScope>,
): Vendor | null {
  const hw = d.width / 2;
  const hl = d.length / 2;
  const { mine, own, lots, others } = scope.get(d.folderId) ?? scope.set(d.folderId, folderScope(layout, d, streets, walked)).get(d.folderId)!;
  const inside = (x: number, z: number) => Math.abs(x - d.x) < hw + 1 && Math.abs(z - d.z) < hl + 1;
  const size = VENDOR_SIZE[kind];
  const reach = Math.hypot(size.w, size.d) / 2;
  const h = hash32(`${d.folderId}#vendor${round}`);
  // Try the folder's streets in a seeded order, at a few points along each, keeping well clear of the ends (junction mouths).
  const order = own.map((r, i) => ({ r, k: hash32(`${r.id}:${round}`) + i })).sort((p, q) => p.k - q.k).map((o) => o.r);
  // Points along the street, every twelfth of its length, in a seeded order (so a colony's vendors spread out along it).
  const ts = Array.from({ length: 11 }, (_, k) => (k + 1) / 12).sort((p, q) => hash32(`${d.folderId}:${round}:${p}`) - hash32(`${d.folderId}:${round}:${q}`));
  for (const road of order) {
    const a = road.points[0];
    const b = road.points[road.points.length - 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 24) continue;
    const ux = (b.x - a.x) / len;
    const uz = (b.z - a.z) / len;
    // The side of the street the folder is on.
    const nx = -uz;
    const nz = ux;
    const side = (d.x - (a.x + b.x) / 2) * nx + (d.z - (a.z + b.z) / 2) * nz >= 0 ? 1 : -1;
    const verge = road.width / 2 + 0.5 + size.d / 2;
    for (const t of ts) {
      const along = len * t;
      if (along < 12 || len - along < 12) continue;
      const cx = a.x + ux * along;
      const cz = a.z + uz * along;
      const x = cx + nx * side * verge;
      const z = cz + nz * side * verge;
      if (!mine.includes(road) && !inside(x, z)) continue;
      if (taken.some((v) => Math.hypot(v.x - x, v.z - z) < VENDOR_GAP)) continue;
      if (market && Math.hypot(x - market.x, z - market.z) < market.radius + reach + 3) continue;
      if (meadows.some((m) => Math.hypot(x - m.x, z - m.z) < 16)) continue;
      if (lots.some((l) => insideLot(l, x, z, reach * 0.6 + 0.6))) continue;
      if (props(x, z, reach + 1)) continue;
      // Off every other street's carriageway and footpath.
      if (others.some((r) => r.id !== road.id && r.points.some((p, i) => i > 0 && segDist(x, z, r.points[i - 1], p) < r.width / 2 + reach + 0.5))) continue;
      const rotationY = Math.atan2(cx - x, cz - z);
      const look = (k: number) => ({ shirt: SHIRTS[(h >>> k) % SHIRTS.length], hat: HATS[(h >>> (k + 3)) % HATS.length], hair: HAIR[(h >>> (k + 6)) % HAIR.length] });
      return {
        id: `${d.folderId}#vendor${round}`,
        folderId: d.folderId,
        label: d.label,
        kind,
        trade: tradeFor(d.path),
        x,
        z,
        rotationY,
        color: COLORS[(h >>> 2) % COLORS.length],
        seller: kind === "icecream" ? { shirt: "#FFFFFF", hat: "#FFFFFF", hair: HAIR[h % HAIR.length] } : look(4),
        shopper: (h >>> 20) % 3 === 0 ? look(11) : null,
        crowd: [],
      };
    }
  }
  return null;
}

/** Where a vendor's waiting shopper stands: beside the stand, on the street side, so the footpath stays open. */
export function shopperSpot(v: Vendor): { x: number; z: number } {
  const size = VENDOR_SIZE[v.kind];
  const lx = size.w / 2 + 0.9;
  const lz = size.d / 2 - 0.2;
  const c = Math.cos(v.rotationY);
  const s = Math.sin(v.rotationY);
  return { x: v.x + lx * c + lz * s, z: v.z - lx * s + lz * c };
}

/** What a vendor blocks: the stand itself, and its shopper. */
export function vendorFootprints(vendors: readonly Vendor[]): Array<{ x: number; z: number; hw: number; hd: number; rotationY: number; kind: "tree" }> {
  return vendors.flatMap((v) => {
    const size = VENDOR_SIZE[v.kind];
    const fp = [{ x: v.x, z: v.z, hw: size.w / 2, hd: size.d / 2, rotationY: v.rotationY, kind: "tree" as const }];
    if (v.shopper) fp.push({ ...shopperSpot(v), hw: 0.45, hd: 0.45, rotationY: v.rotationY, kind: "tree" as const });
    for (const p of crowdSpots(v)) fp.push({ ...p, hw: 0.4, hd: 0.4, rotationY: v.rotationY, kind: "tree" as const });
    return fp;
  });
}

/** Keep-out discs (traffic's parked vehicles stay clear of the stands). */
export const vendorKeepOut = (vendors: readonly Vendor[]) => vendors.map((v) => ({ x: v.x, z: v.z, r: Math.hypot(VENDOR_SIZE[v.kind].w, VENDOR_SIZE[v.kind].d) / 2 + 1.5 }));
