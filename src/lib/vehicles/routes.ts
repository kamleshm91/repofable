import { hash32 } from "../layout/random";
import { ROUTE_HALF_WIDTH, type Junction, type Pt, type Route } from "./types";

export interface RoadIn {
  id: string;
  /** Only streets are driven on: footpaths, stairs and bridges are left out by the caller. */
  points: Pt[];
  width: number;
}

/** True when a circle of radius r at (x, z) touches something solid. */
export type Blocker = (x: number, z: number, r: number) => boolean;

export const SAMPLE_STEP = 2;
export const MIN_ROUTE = 26;

/** Points along a polyline every `step`, with the original corners kept. */
export function densify(points: readonly Pt[], step: number): { pts: Pt[]; cum: number[] } {
  const pts: Pt[] = [points[0]];
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.round(len / step));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      pts.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      cum.push(cum[cum.length - 1] + len / n);
    }
  }
  return { pts, cum };
}

/**
 * Drivable routes: every street cut into the stretches that are clear of buildings, trees, fences and street furniture
 * for the widest vehicle (so a route can never clip a building, by construction; the audit checks it again independently).
 */
export function planRoutes(roads: readonly RoadIn[], blocked: Blocker): Route[] {
  const out: Route[] = [];
  for (const road of roads) {
    if (road.points.length < 2) continue;
    let { pts, cum } = densify(road.points, SAMPLE_STEP);
    let clear = pts.map((p) => !blocked(p.x, p.z, ROUTE_HALF_WIDTH));
    const f = pts[0];
    const g = pts[pts.length - 1];
    const loop = road.points.length > 3 && Math.hypot(f.x - g.x, f.z - g.z) < 1;
    const cut = clear.indexOf(false);
    if (loop && cut > 0) {
      // A loop that is blocked somewhere: start it at the blockage, so the clear stretch across the seam stays one route.
      const ring = pts.slice(0, -1);
      const ok = clear.slice(0, -1);
      pts = [...ring.slice(cut), ...ring.slice(0, cut + 1)];
      clear = [...ok.slice(cut), ...ok.slice(0, cut + 1)];
      cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    }
    let start = -1;
    let k = 0;
    const flush = (end: number) => {
      // Samples start..end inclusive form a clear run.
      if (start < 0) return;
      const run = pts.slice(start, end + 1);
      const rc = cum.slice(start, end + 1).map((c) => c - cum[start]);
      const length = rc[rc.length - 1];
      if (length >= MIN_ROUTE) out.push({ id: `${road.id}#${k++}`, roadId: road.id, width: road.width, points: run, cum: rc, length });
      start = -1;
    };
    for (let i = 0; i < pts.length; i++) {
      if (clear[i]) {
        if (start < 0) start = i;
      } else flush(i - 1);
    }
    flush(pts.length - 1);
  }
  return out;
}

/** Position and unit tangent at arc length s (clamped). */
export function pointAt(route: Route, s: number): { x: number; z: number; tx: number; tz: number } {
  const c = Math.min(route.length, Math.max(0, s));
  let lo = 1;
  let hi = route.cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (route.cum[mid] < c) lo = mid + 1;
    else hi = mid;
  }
  const a = route.points[lo - 1];
  const b = route.points[lo];
  const seg = route.cum[lo] - route.cum[lo - 1] || 1;
  const t = (c - route.cum[lo - 1]) / seg;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  return { x: a.x + dx * t, z: a.z + dz * t, tx: dx / len, tz: dz / len };
}

const CELL = 12;

/** Where routes cross or end on another route: the places vehicles take turns. */
export function findJunctions(routes: readonly Route[]): Junction[] {
  const grid = new Map<number, Array<{ r: number; i: number }>>();
  const key = (cx: number, cz: number) => cx * 73856093 + cz * 19349663;
  routes.forEach((route, r) => {
    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1];
      const b = route.points[i];
      const x0 = Math.floor(Math.min(a.x, b.x) / CELL);
      const x1 = Math.floor(Math.max(a.x, b.x) / CELL);
      const z0 = Math.floor(Math.min(a.z, b.z) / CELL);
      const z1 = Math.floor(Math.max(a.z, b.z) / CELL);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const k = key(cx, cz);
        const list = grid.get(k);
        if (list) list.push({ r, i });
        else grid.set(k, [{ r, i }]);
      }
    }
  });
  const found = new Map<string, Junction>();
  const add = (x: number, z: number, ra: number, rb: number) => {
    const k = `${Math.round(x / 4)}:${Math.round(z / 4)}`;
    const j = found.get(k);
    if (j) {
      for (const r of [ra, rb]) if (!j.routes.includes(r)) j.routes.push(r);
    } else found.set(k, { x, z, routes: [ra, rb] });
  };
  const seen = new Set<string>();
  for (const list of grid.values()) {
    for (let p = 0; p < list.length; p++) {
      for (let q = p + 1; q < list.length; q++) {
        const A = list[p];
        const B = list[q];
        if (A.r === B.r) continue;
        const id = A.r < B.r ? `${A.r}.${A.i}|${B.r}.${B.i}` : `${B.r}.${B.i}|${A.r}.${A.i}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const a = routes[A.r].points[A.i - 1];
        const b = routes[A.r].points[A.i];
        const c = routes[B.r].points[B.i - 1];
        const d = routes[B.r].points[B.i];
        const hit = segmentCrossing(a, b, c, d) ?? nearEnd(routes[A.r], routes[B.r], a, b, c, d);
        if (hit) add(hit.x, hit.z, A.r, B.r);
      }
    }
  }
  return [...found.values()].sort((u, v) => u.x - v.x || u.z - v.z);
}

function segmentCrossing(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const r = { x: b.x - a.x, z: b.z - a.z };
  const s = { x: d.x - c.x, z: d.z - c.z };
  const den = r.x * s.z - r.z * s.x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - a.x) * s.z - (c.z - a.z) * s.x) / den;
  const u = ((c.x - a.x) * r.z - (c.z - a.z) * r.x) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + r.x * t, z: a.z + r.z * t };
}

/** A route that ends beside another (a T) never crosses it exactly after clearing: treat a close end as a junction. */
function nearEnd(ra: Route, rb: Route, a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const T = 5;
  const ends: Array<[Pt, Pt, Pt]> = [];
  if (a === ra.points[0] || b === ra.points[ra.points.length - 1]) ends.push([a === ra.points[0] ? a : b, c, d]);
  if (c === rb.points[0] || d === rb.points[rb.points.length - 1]) ends.push([c === rb.points[0] ? c : d, a, b]);
  for (const [p, s0, s1] of ends) {
    const dx = s1.x - s0.x;
    const dz = s1.z - s0.z;
    const len2 = dx * dx + dz * dz || 1;
    const t = Math.min(1, Math.max(0, ((p.x - s0.x) * dx + (p.z - s0.z) * dz) / len2));
    if (Math.hypot(p.x - (s0.x + dx * t), p.z - (s0.z + dz * t)) < T) return { x: p.x, z: p.z };
  }
  return null;
}

/** Stable per-route hash used for tie-breaks. */
export const routeRank = (r: Route): number => hash32(r.id);
