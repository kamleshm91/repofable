import type { Pt } from "./types";

interface StreetLike {
  id: string;
  kind?: string;
  points: Pt[];
  width: number;
}

/** A street end this far from the street it points at is carried on to it. */
export const JOIN_REACH = 34;

/**
 * Streets that stop a little short of the street they head for (the layout leaves a gap where a folder's boundary runs) are carried on
 * to its centre line, so the town reads as one open network: the crossing street's footpath no longer runs past a dead end, and
 * vehicles and people can pass through. Only an end that points at the other street (within ~40 degrees) is joined; the layout itself
 * is untouched, callers use the returned copies. Pure and deterministic.
 */
export function joinStreets<T extends StreetLike>(roads: readonly T[], blocked?: (x: number, z: number, r: number) => boolean): T[] {
  const streets = roads.filter((r) => r.kind !== "path" && r.kind !== "bridge" && r.points.length >= 2);
  // Each street's extent, so an end only measures itself against the streets within reach (a big town has thousands).
  const boxes = new Map(
    streets.map((o) => {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const p of o.points) {
        x0 = Math.min(x0, p.x);
        x1 = Math.max(x1, p.x);
        z0 = Math.min(z0, p.z);
        z1 = Math.max(z1, p.z);
      }
      return [o, { x0: x0 - JOIN_REACH, x1: x1 + JOIN_REACH, z0: z0 - JOIN_REACH, z1: z1 + JOIN_REACH }] as const;
    }),
  );
  return roads.map((road) => {
    if (road.kind === "path" || road.kind === "bridge" || road.points.length < 2) return road;
    // A loop (the ring road) has no ends to carry on.
    const f = road.points[0];
    const g = road.points[road.points.length - 1];
    if (road.points.length > 3 && Math.hypot(f.x - g.x, f.z - g.z) < 1) return road;
    let pts = road.points;
    const n = pts.length;
    for (const atStart of [true, false]) {
      const end = atStart ? pts[0] : pts[pts.length - 1];
      const prev = atStart ? pts[1] : pts[pts.length - 2];
      const ux = end.x - prev.x;
      const uz = end.z - prev.z;
      const ul = Math.hypot(ux, uz);
      if (ul < 1e-6) continue;
      let best: { d: number; q: Pt } | null = null;
      for (const o of streets) {
        if (o === road) continue;
        const bb = boxes.get(o)!;
        if (end.x < bb.x0 || end.x > bb.x1 || end.z < bb.z0 || end.z > bb.z1) continue;
        for (let i = 1; i < o.points.length; i++) {
          const a = o.points[i - 1];
          const b = o.points[i];
          const ex = b.x - a.x;
          const ez = b.z - a.z;
          const t = Math.min(1, Math.max(0, ((end.x - a.x) * ex + (end.z - a.z) * ez) / (ex * ex + ez * ez || 1)));
          const q = { x: a.x + ex * t, z: a.z + ez * t };
          const d = Math.hypot(q.x - end.x, q.z - end.z);
          // Already touching (the usual join) or too far, and it must lie ahead of the end.
          if (d <= o.width / 2 + 1.5 || d > JOIN_REACH) continue;
          if (((q.x - end.x) * ux + (q.z - end.z) * uz) / (d * ul) < 0.75) continue;
          if (!best || d < best.d) best = { d, q };
        }
      }
      if (!best) continue;
      // Never carry a street through a house (D-090): an end whose extension would cross one stays where the layout left it.
      if (blocked) {
        const q = best.q;
        const n = Math.ceil(best.d);
        let hit = false;
        for (let k = 1; k <= n && !hit; k++) hit = blocked(end.x + ((q.x - end.x) * k) / n, end.z + ((q.z - end.z) * k) / n, road.width / 2);
        if (hit) continue;
      }
      pts = atStart ? [best.q, ...pts] : [...pts, best.q];
    }
    return pts === road.points || pts.length === n ? road : { ...road, points: pts };
  });
}

const cache = new WeakMap<object, unknown>();
/** Arrays that are already joined: joining them again must not undo an end that was left short on purpose (a house in the way). */
const joined = new WeakSet<object>();

/** `joinStreets`, once per roads array. An array this returned is returned as it is. */
export function joinedStreets<T extends StreetLike>(roads: readonly T[], blocked?: (x: number, z: number, r: number) => boolean): T[] {
  if (joined.has(roads)) return roads as T[];
  let hit = cache.get(roads) as T[] | undefined;
  if (!hit) {
    hit = joinStreets(roads, blocked);
    cache.set(roads, hit);
    joined.add(hit);
  }
  return hit;
}
