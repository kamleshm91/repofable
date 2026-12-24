import type { LayoutModel } from "@/types";
import { RING_CORNER, RING_OFFSET, RING_WIDTH } from "./streetNetwork";

/** Grass left between the ring road's outer edge and the sand (world units). */
export const BEACH_VERGE = 3;

/** A rounded rectangle centred on the origin: half sizes and corner radius. */
export interface RoundedRect {
  hw: number;
  hd: number;
  r: number;
}

/**
 * Where the beach begins (D-120): the ring road's outer edge plus a grass verge, as a rounded rectangle whose corners follow the
 * road's own. Everything between this and the island's edge is sand.
 */
export function beachInner(bounds: LayoutModel["bounds"]): RoundedRect {
  const a = bounds.width / 2 + RING_OFFSET;
  const b = bounds.depth / 2 + RING_OFFSET;
  const out = RING_WIDTH / 2 + BEACH_VERGE;
  return { hw: a + out, hd: b + out, r: Math.min(RING_CORNER, a, b) + out };
}

/** Whether (x, z) lies inside a rounded rectangle grown by `pad`. */
export function insideRounded(rr: RoundedRect, x: number, z: number, pad = 0): boolean {
  const hw = rr.hw + pad;
  const hd = rr.hd + pad;
  const r = rr.r + pad;
  if (Math.abs(x) > hw || Math.abs(z) > hd) return false;
  const dx = Math.max(Math.abs(x) - (hw - r), 0);
  const dz = Math.max(Math.abs(z) - (hd - r), 0);
  return Math.hypot(dx, dz) <= r;
}
