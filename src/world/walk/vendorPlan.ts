import { hash32 } from "@/lib/layout/random";
import type { LayoutModel } from "@/types";
import { planMarket, tradeFor, type Trade } from "../marketPlan";
import { allProps, meadowsFor, propKeepOut } from "./propPlan";

/**
 * Street vendors in every neighbourhood (D-087), so trade is not only in the market: a kiosk selling what its folder makes, an ice-cream
 * cart, a flower barrow. Each belongs to a folder: it stands on that folder's own street, on the verge just beyond the footpath on the
 * folder's side, faces the street, and carries the folder's name on its sign.
 *
 *   2+ files     a kiosk of the folder's trade (see `tradeFor`), or a treat cart if its files are all in subfolders
 *   12+ files    and an ice-cream cart or a flower barrow (seeded)
 *   top level with 40+ files: the other treat cart too
 *
 * Spots keep clear of houses, junctions, the market, paddocks, every scenery prop and each other. Capped by the quality tier.
 */

export type VendorKind = "kiosk" | "icecream" | "flowercart";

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
}

/** Size of each kind, world units (width along the street, depth across it). */
export const VENDOR_SIZE: Record<VendorKind, { w: number; d: number }> = {
  kiosk: { w: 3.4, d: 2.0 },
  icecream: { w: 2.8, d: 1.6 },
  flowercart: { w: 3.0, d: 2.0 },
};

const COLORS = ["#FF8FB5", "#8FD3FF", "#B9F08A", "#FFD36B", "#C9A8FF", "#FF9A6B", "#7FE0C8"] as const;
const SHIRTS = ["#E0602C", "#3A7BD5", "#2BAE8E", "#9A4FBF", "#E8B53A", "#D9466E", "#5C8A3A", "#F2F2F2"] as const;
const HATS = ["#F2E6C9", "#2F4A7A", "#B8402C", "#3B2A20", "#FFD36B", "#1FB5A8", "#FFFFFF"] as const;
const HAIR = ["#4B3524", "#2A1D14", "#8A5A2B", "#C98A3A", "#1E1E1E"] as const;

/** Vendors per tier's decor budget. */
export const vendorCap = (budget: number): number => (budget <= 0 ? 0 : budget >= 6000 ? 48 : budget >= 3000 ? 30 : 10);

function insideLot(l: LayoutModel["lots"][number], x: number, z: number, pad: number): boolean {
  const dx = x - l.x;
  const dz = z - l.z;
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
  const cap = vendorCap(budget);
  if (cap === 0) return [];
  const props = propKeepOut(allProps(layout, budget));
  const market = planMarket(layout);
  const meadows = meadowsFor(layout, budget);
  const streets = layout.roads.filter((r) => r.kind === "street");
  const out: Vendor[] = [];

  // Every folder's wish list, biggest folders first so a tight cap keeps the busiest neighbourhoods.
  const wishes: Array<{ d: LayoutModel["districts"][number]; kinds: VendorKind[]; own: number }> = [];
  // `own` below is the folder's total file count (sorting key).
  for (const d of layout.districts) {
    if (d.level < 1) continue;
    const own = layout.lots.filter((l) => l.fileId.startsWith(d.folderId) && !l.fileId.slice(d.folderId.length).includes("/")).length;
    const total = layout.lots.filter((l) => l.fileId.startsWith(d.folderId)).length;
    const trade = tradeFor(d.path);
    const kinds: VendorKind[] = [];
    const treat: VendorKind = trade === "flowers" || hash32(`${d.folderId}#treat`) % 2 === 0 ? "icecream" : "flowercart";
    if (total >= 2) kinds.push(own >= 2 ? (trade === "flowers" ? "flowercart" : "kiosk") : treat);
    if (total >= 12) kinds.push(kinds[0] === treat ? "kiosk" : treat);
    if (d.level === 1 && total >= 40) kinds.push(treat === "icecream" ? "flowercart" : "icecream");
    if (kinds.length) wishes.push({ d, kinds, own: total });
  }
  wishes.sort((p, q) => q.own - p.own || (p.d.path < q.d.path ? -1 : 1));

  // Big folders' second and third vendors come before small folders' first, so a tight cap still has treat carts as well as kiosks.
  const queue = wishes.flatMap(({ d, kinds }, rank) => kinds.map((kind, round) => ({ d, kind, round, p: rank + round * 5 })));
  queue.sort((x, y) => x.p - y.p || x.round - y.round);
  for (const { d, kind, round } of queue) {
    if (out.length >= cap) break;
    const v = place(layout, d, kind, round, streets, props, market, meadows, out);
    if (v) out.push(v);
  }
  return out;
}

function place(
  layout: LayoutModel,
  d: LayoutModel["districts"][number],
  kind: VendorKind,
  round: number,
  streets: LayoutModel["roads"],
  props: (x: number, z: number, r: number) => boolean,
  market: ReturnType<typeof planMarket>,
  meadows: ReturnType<typeof meadowsFor>,
  taken: readonly Vendor[],
): Vendor | null {
  const own = streets.filter((r) => r.id.startsWith(d.folderId + "#street-"));
  const size = VENDOR_SIZE[kind];
  const reach = Math.hypot(size.w, size.d) / 2;
  const h = hash32(`${d.folderId}#vendor${round}`);
  // Try the folder's streets in a seeded order, at a few points along each, keeping well clear of the ends (junction mouths).
  const order = own.map((r, i) => ({ r, k: hash32(`${r.id}:${round}`) + i })).sort((p, q) => p.k - q.k).map((o) => o.r);
  const ts = round === 0 ? [0.5, 0.35, 0.65, 0.22, 0.78, 0.42, 0.58] : [0.3, 0.7, 0.45, 0.55, 0.15, 0.85, 0.62, 0.38];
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
      if (layout.lots.some((l) => insideLot(l, x, z, reach * 0.6 + 0.6))) continue;
      if (props(x, z, reach + 1)) continue;
      if (market && Math.hypot(x - market.x, z - market.z) < market.radius + reach + 3) continue;
      if (meadows.some((m) => Math.hypot(x - m.x, z - m.z) < 16)) continue;
      if (taken.some((v) => Math.hypot(v.x - x, v.z - z) < 16)) continue;
      // Off every other street's carriageway and footpath.
      if (streets.some((r) => r !== road && r.points.some((p, i) => i > 0 && segDist(x, z, r.points[i - 1], p) < r.width / 2 + reach + 0.5))) continue;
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
        shopper: (h >>> 20) % 2 === 0 ? look(11) : null,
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
    return fp;
  });
}

/** Keep-out discs (traffic's parked vehicles stay clear of the stands). */
export const vendorKeepOut = (vendors: readonly Vendor[]) => vendors.map((v) => ({ x: v.x, z: v.z, r: Math.hypot(VENDOR_SIZE[v.kind].w, VENDOR_SIZE[v.kind].d) / 2 + 1.5 }));
