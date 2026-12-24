import { clamp } from "@/lib/layout/random";

/** Extra ground the courier may stand on beyond the island's edge (a pier): an axis-aligned rectangle. */
export interface WalkableRect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface IslandPlan {
  /** Piers and the like: walkable although outside the rounded rectangle. */
  extra?: WalkableRect[];
  /** Outer size of the rounded rectangle the island stands on. */
  width: number;
  depth: number;
  /** Corner radius of that rectangle. */
  radius: number;
  /** Ground left between the town's edge and the island's edge. */
  margin: number;
  /** Half-size of the square water plane: far enough that its edge is always inside the fog. */
  waterHalf: number;
}

/** Extra ground between the ring road and the water, so even a small town has a beach worth walking on (D-120). */
export const BEACH_ROOM = 10;

/**
 * A finite island with rounded corners around the town. The margin is sized so every corner of the town's
 * rectangle stays on land: a corner point sits at distance (radius - margin) * sqrt(2) from the arc's centre,
 * which must not exceed the radius, so margin >= radius * (1 - 1/sqrt(2)), about 0.293 radius.
 */
export function planIsland(bounds: { width: number; depth: number }, maxDistance: number): IslandPlan {
  const radius = clamp(Math.min(bounds.width, bounds.depth) * 0.2, 10, 160);
  // Room for the ring road (D-084) and a beach beyond it, also at the rounded corners; BEACH_ROOM more for a proper beach (D-120).
  const margin = Math.max(radius * 0.3 + 17, 26) + BEACH_ROOM;
  return {
    width: bounds.width + 2 * margin,
    depth: bounds.depth + 2 * margin,
    radius,
    margin,
    waterHalf: Math.max(maxDistance * 4, 400),
  };
}

/** True if (x, z) lies on the island's rounded rectangle (centred on the origin). */
export function isOnIsland(plan: IslandPlan, x: number, z: number): boolean {
  if (plan.extra?.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1)) return true;
  const hw = plan.width / 2;
  const hd = plan.depth / 2;
  const dx = Math.max(Math.abs(x) - (hw - plan.radius), 0);
  const dz = Math.max(Math.abs(z) - (hd - plan.radius), 0);
  return Math.abs(x) <= hw && Math.abs(z) <= hd && Math.hypot(dx, dz) <= plan.radius + 1e-9;
}
