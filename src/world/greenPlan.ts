import type { Landmark } from "@/types";

/**
 * The plan of a court's green (D-102), shared by the walk world's planting and the town map, so the map's tree dots stand where the trees
 * do. Pure.
 */

/** The tree ring stands this far in from the green's edge. */
export const GREEN_INSET = 2.5;
/** Half the width of the gap left in the ring where a lane comes in (the north and south sides). */
export const GREEN_GATE = 5;
/** About this far between trees of the ring. */
const RING_STEP = 9;

export interface GreenSpot {
  x: number;
  z: number;
}

/** The ring's trees, side by side round the edge (north, east, south, west), none in a gate; `side` and `k` seed each tree. */
export function greenRing(g: Pick<Landmark, "x" | "z" | "width" | "length">): Array<GreenSpot & { side: number; k: number }> {
  const hw = (g.width ?? 0) / 2 - GREEN_INSET;
  const hl = (g.length ?? 0) / 2 - GREEN_INSET;
  const out: Array<GreenSpot & { side: number; k: number }> = [];
  const sides: Array<[number, number, number, number, boolean]> = [
    [-hw, -hl, hw, -hl, true],
    [hw, -hl, hw, hl, false],
    [hw, hl, -hw, hl, true],
    [-hw, hl, -hw, -hl, false],
  ];
  sides.forEach(([ax, az, bx, bz, gated], side) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / RING_STEP));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const lx = ax + (bx - ax) * t;
      if (gated && Math.abs(lx) < GREEN_GATE) continue;
      out.push({ x: g.x + lx, z: g.z + az + (bz - az) * t, side, k });
    }
  });
  return out;
}

/** The lamps either side of each gate (north and south). */
export function greenGateLamps(g: Pick<Landmark, "x" | "z" | "length">): GreenSpot[] {
  const hl = (g.length ?? 0) / 2 - GREEN_INSET;
  return [-hl, hl].flatMap((dz) => [-1, 1].map((sx) => ({ x: g.x + sx * (GREEN_GATE + 0.5), z: g.z + dz })));
}

/** The benches on an inner ring, on the diagonals. */
export function greenBenches(g: Pick<Landmark, "x" | "z" | "width" | "length">): GreenSpot[] {
  const hw = (g.width ?? 0) / 2;
  const hl = (g.length ?? 0) / 2;
  const r = Math.min(hw, hl) * 0.55;
  return [1, 3, 5, 7].map((a) => ({ x: g.x + Math.cos((a * Math.PI) / 4) * r * (hw / Math.min(hw, hl)) * 0.85, z: g.z + Math.sin((a * Math.PI) / 4) * r }));
}

/** The big tree's canopy in the middle: a bigger green has a bigger tree. */
export const greenHeartCanopy = (g: Pick<Landmark, "width" | "length">): number => Math.min(11, 6 + Math.min(g.width ?? 0, g.length ?? 0) * 0.125);
