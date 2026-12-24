import type { LayoutModel } from "@/types";
import { goodsOf, type Goods, type ShopKind } from "./goods";
import { STALL, planMarkets, type Trade } from "./marketPlan";
import { VENDOR_SIZE, isShow, planVendors } from "./walk/vendorPlan";

/**
 * Every shop in town (D-121), in one list: the market squares' stalls (one per top-level folder, D-086) and the street vendors'
 * kiosks, ice-cream carts and flower barrows (D-087). Shows have an audience, not customers, so they are not shops. Each belongs to a
 * folder, sells what that folder's trade says, and serves at its front, where the courier and the customers stand.
 */
export interface Shop {
  id: string;
  kind: ShopKind;
  label: string;
  folderId: string;
  trade: Trade;
  x: number;
  z: number;
  /** The front (the counter) faces +z, turned by this. */
  rotationY: number;
  /** Width along the counter and depth, world units. */
  w: number;
  d: number;
  /** Awning or cart colour. */
  color: string;
  goods: Goods;
}

const cache = new WeakMap<LayoutModel, Map<number, Shop[]>>();

export function planShops(layout: LayoutModel, budget: number): Shop[] {
  const per = cache.get(layout) ?? cache.set(layout, new Map()).get(layout)!;
  const hit = per.get(budget);
  if (hit) return hit;
  const out: Shop[] = [];
  planMarkets(layout).forEach((m, mi) =>
    m.stalls.forEach((st, k) => out.push({ id: `market${mi}#stall${k}`, kind: "stall", label: st.label, folderId: st.folderId, trade: st.trade, x: st.x, z: st.z, rotationY: st.rotationY, w: STALL.w, d: STALL.d, color: st.awning, goods: goodsOf("stall", st.trade, st.awning) })),
  );
  for (const v of planVendors(layout, budget)) {
    if (isShow(v.kind)) continue;
    const kind = v.kind as Exclude<ShopKind, "stall">;
    out.push({ id: v.id, kind, label: v.label, folderId: v.folderId, trade: v.trade, x: v.x, z: v.z, rotationY: v.rotationY, w: VENDOR_SIZE[v.kind].w, d: VENDOR_SIZE[v.kind].d, color: v.color, goods: goodsOf(kind, v.trade, v.color) });
  }
  per.set(budget, out);
  return out;
}

/** Where someone stands to be served: in the middle of the shop's front, a step out from the counter. */
export function shopFront(s: Pick<Shop, "x" | "z" | "rotationY" | "d">, step = 1.3): { x: number; z: number } {
  return { x: s.x + Math.sin(s.rotationY) * (s.d / 2 + step), z: s.z + Math.cos(s.rotationY) * (s.d / 2 + step) };
}

/**
 * The shop the courier is standing at: the nearest whose front is within `reach`, and only from in front of it (not from behind the
 * stall or its side), or null.
 */
export function shopAt(shops: readonly Shop[], x: number, z: number, reach: number): Shop | null {
  let best: Shop | null = null;
  let bd = reach;
  for (const s of shops) {
    if (Math.abs(s.x - x) > reach + s.w || Math.abs(s.z - z) > reach + s.w) continue;
    const f = shopFront(s);
    const d = Math.hypot(f.x - x, f.z - z);
    // In front: past the counter's line, not round the back.
    const ahead = (x - s.x) * Math.sin(s.rotationY) + (z - s.z) * Math.cos(s.rotationY);
    if (d < bd && ahead > s.d / 2 - 0.2) {
      bd = d;
      best = s;
    }
  }
  return best;
}
