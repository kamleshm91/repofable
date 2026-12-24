import { hash32, mulberry32 } from "@/lib/layout";
import type { MarketPlan } from "./marketPlan";
import { PLAYER_SCALE } from "./walk/state";

type Point = { x: number; z: number };

/** Where a stroller sits on a bench: the spot on the seat and the way they face (the bench's rotationY). */
export interface SeatSpot {
  x: number;
  z: number;
  heading: number;
}

/** A walk round a square (D-117): the route, what is at each end (a seat on a bench, or null for a stall counter), and the pause there. */
export interface Stroll {
  path: Point[];
  seats: [SeatSpot | null, SeatSpot | null];
  dwell: number;
  /** The stall (index into the square's stalls) whose counter is at each end, where the stroller buys something (D-121), or null. */
  stalls: [number | null, number | null];
}

/** Two seats on every bench: either side of its middle, a quarter of its width out. The courier sits in the middle (bench.ts). */
export function benchSpots(m: Pick<MarketPlan, "benches">, scale = PLAYER_SCALE): SeatSpot[] {
  return m.benches.flatMap((b) => {
    const rx = Math.cos(b.rotationY);
    const rz = -Math.sin(b.rotationY);
    return [-1, 1].map((s) => ({ x: b.x + rx * s * 0.26 * scale, z: b.z + rz * s * 0.26 * scale, heading: b.rotationY }));
  });
}

const TAU = Math.PI * 2;
const norm = (a: number) => ((a % TAU) + TAU) % TAU;

/** Points round a circle from angle a0, going `sweep` (signed) radians, about every `step` units. */
function arc(cx: number, cz: number, r: number, a0: number, sweep: number, step = 1.2): Point[] {
  const n = Math.max(2, Math.ceil((Math.abs(sweep) * r) / step));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + (sweep * i) / n;
    return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r };
  });
}

/** Along a closed loop from index i0, `count` points on, in direction dir. */
function alongLoop(loop: readonly Point[], i0: number, count: number, dir: 1 | -1): Point[] {
  const n = loop.length;
  return Array.from({ length: count + 1 }, (_, k) => loop[(((i0 + dir * k) % n) + n) % n]);
}

const nearestIndex = (loop: readonly Point[], p: Point) => loop.reduce((best, q, i) => (Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(loop[best].x - p.x, loop[best].z - p.z) ? i : best), 0);

const angleGap = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const nearestAngleIndex = (loop: readonly Point[], c: Point, a: number) =>
  loop.reduce((best, q, i) => (angleGap(Math.atan2(q.z - c.z, q.x - c.x), a) < angleGap(Math.atan2(loop[best].z - c.z, loop[best].x - c.x), a) ? i : best), 0);

/** Chaikin's corner cutting: each pass rounds every corner, keeping the ends, so a route of straight legs becomes a smooth curve. */
export function smooth(path: readonly Point[], passes = 2): Point[] {
  let p = [...path];
  for (let k = 0; k < passes; k++) {
    const out: Point[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i];
      const b = p[i + 1];
      out.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}

/** Drops points closer together than `min`, so a route has no zero-length steps (they would spin a walker's heading). */
function dedupe(path: readonly Point[], min = 0.05): Point[] {
  const out: Point[] = [];
  for (const p of path) if (!out.length || Math.hypot(p.x - out[out.length - 1].x, p.z - out[out.length - 1].z) > min) out.push(p);
  // The end is where the walker means to stop (a seat): it is kept, in place of the point just before it if they nearly meet.
  const last = path[path.length - 1];
  if (last && out[out.length - 1] !== last) {
    if (out.length > 1) out[out.length - 1] = last;
    else out.push(last);
  }
  return out;
}

/** The route walked again with a point every `step` (ends kept): even steps, so corner cutting rounds every corner alike. */
function resample(path: readonly Point[], step: number): Point[] {
  const out: Point[] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return out;
}

/** A gentle meander: each point moved sideways by a slow wave along the route, zero at the ends so it still arrives where it meant to. */
function meander(path: readonly Point[], amp: number, phase: number): Point[] {
  let s = 0;
  const total = path.reduce((acc, p, i) => (i ? acc + Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z) : 0), 0) || 1;
  return path.map((p, i) => {
    if (i > 0) s += Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z);
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(path.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const d = Math.hypot(dx, dz) || 1;
    const fade = Math.min(1, s / 3, (total - s) / 3);
    const off = Math.sin(s / 6.5 + phase) * amp * Math.max(0, fade);
    return { x: p.x - (dz / d) * off, z: p.z + (dx / d) * off };
  });
}

/**
 * Walks round a square that look like people out for a stroll (D-117), not a march round its edge. Each one starts at an end (a stall
 * counter, or a seat on a bench), follows the market aisle to a path, turns in along it to the ring round the fountain (between the
 * basin and the benches), goes part of the way round it, and ends at a seat or goes back out to another counter. Corners are rounded and
 * the line wavers a little. A seat is used by one stroller only, so sitters never share a place. Deterministic from `key`.
 */
export function planStrolls(m: MarketPlan, count: number, key: string, scale = PLAYER_SCALE): Stroll[] {
  if (count <= 0 || m.aisle.length < 4) return [];
  const aisle = m.aisle;
  // The ring walkers take round the fountain: between its basin and the fronts of the benches, which face the water, so a sitter steps
  // off the ring straight onto a seat.
  const ringR = m.fountainR + 1.3;
  // A customer stands in front of a counter, at one of three places along it, so two at the same stall stand side by side (D-121).
  const counterAt = (k: number, slot: number) => {
    const st = m.stalls[k];
    const lx = (slot - 1) * 1.3;
    const lz = 3.4 / 2 + 1.6;
    const c = Math.cos(st.rotationY);
    const sn = Math.sin(st.rotationY);
    return { x: st.x + lx * c + lz * sn, z: st.z - lx * sn + lz * c };
  };
  const spots = m.benches.length && m.rosette > m.fountainR + 2.5 ? benchSpots(m, scale) : [];
  const free = [...spots];
  const out: Stroll[] = [];
  // Where each path meets the aisle and the ring: the spokes that join them.
  const spokes = m.paths.map((p) => {
    const a = Math.atan2(p.z1 - m.z, p.x1 - m.x);
    // The aisle point the path's own line crosses: nearest in angle, not in distance (on a squarish aisle the nearest point to a far
    // spot is a corner, and a spoke from there would cut across a bed).
    const outer = aisle[nearestAngleIndex(aisle, m, a)];
    return { a, outer, inner: { x: m.x + Math.cos(a) * ringR, z: m.z + Math.sin(a) * ringR } };
  });
  for (let i = 0; i < count; i++) {
    const rng = mulberry32(hash32(`${key}:stroll:${i}`));
    // Ends: a seat for one stroller in two while seats last (each takes two, one at each end), else a stall counter.
    const sits = free.length >= 2 && i % 2 === 0;
    const startSeat = sits ? free.splice(Math.floor(rng() * free.length), 1)[0] : null;
    const endSeat = sits ? free.splice(Math.floor(rng() * free.length), 1)[0] : null;
    const stallAt: [number | null, number | null] = [null, null];
    const counter = (e: 0 | 1) => {
      if (!m.stalls.length) return aisle[Math.floor(rng() * aisle.length)];
      const k = Math.floor(rng() * m.stalls.length);
      stallAt[e] = k;
      return counterAt(k, (i + e) % 3);
    };
    const start = startSeat ?? counter(0);
    const end = endSeat ?? counter(1);
    const legs: Point[] = [];
    const toRing = (from: Point, a0: number): number => {
      // Along the aisle to the spoke nearest the way it is heading, in along it, to the ring.
      const spoke = spokes.length ? spokes.reduce((b, sp) => (angleGap(sp.a, a0) < angleGap(b.a, a0) ? sp : b)) : null;
      if (!spoke) {
        legs.push({ x: m.x + Math.cos(a0) * ringR, z: m.z + Math.sin(a0) * ringR });
        return a0;
      }
      const i0 = nearestIndex(aisle, from);
      const i1 = aisle.indexOf(spoke.outer);
      const n = aisle.length;
      const fwd = (((i1 - i0) % n) + n) % n;
      const dir: 1 | -1 = fwd <= n / 2 ? 1 : -1;
      const walk = alongLoop(aisle, i0, dir === 1 ? fwd : n - fwd, dir);
      // The aisle point nearest the counter may lie behind it: joining the aisle there would mean a step back first.
      if (walk.length >= 2 && (walk[0].x - from.x) * (walk[1].x - walk[0].x) + (walk[0].z - from.z) * (walk[1].z - walk[0].z) < 0) walk.shift();
      legs.push(...walk);
      legs.push(spoke.inner);
      return spoke.a;
    };
    if (startSeat) {
      const a = Math.atan2(startSeat.z - m.z, startSeat.x - m.x);
      // The bench faces the fountain: standing up and stepping forward lands on the ring.
      legs.push(startSeat, { x: m.x + Math.cos(a) * ringR, z: m.z + Math.sin(a) * ringR });
    } else {
      legs.push(start);
      toRing(start, Math.atan2(start.z - m.z, start.x - m.x));
    }
    // Round the ring to the end's side, the short way.
    const here = legs[legs.length - 1];
    const aHere = Math.atan2(here.z - m.z, here.x - m.x);
    // Round to the end's own side: a seat's angle, or for a counter the spoke it leaves by.
    const toward = Math.atan2(end.z - m.z, end.x - m.x);
    const exit = endSeat || !spokes.length ? null : spokes.reduce((b, sp) => (angleGap(sp.a, toward) < angleGap(b.a, toward) ? sp : b));
    const aEnd = exit ? exit.a : toward;
    let sweep = Math.atan2(Math.sin(aEnd - aHere), Math.cos(aEnd - aHere));
    // An end right beside the start: a lap round the fountain first (a whole lap, so it still comes off where it meant to).
    if (Math.abs(sweep) < 0.6) sweep += (sweep < 0 ? -1 : 1) * TAU;
    legs.push(...arc(m.x, m.z, ringR, norm(aHere), sweep).slice(1));
    if (endSeat) {
      legs.push(endSeat);
    } else {
      // Out along the spoke nearest the counter, then along the aisle to it (the reverse of the way in).
      const saved = legs.length;
      toRing(end, aEnd);
      const outLegs = legs.splice(saved).reverse();
      legs.push(...outLegs.slice(1), end);
    }
    const route = dedupe(smooth(meander(resample(dedupe(legs, 0.4), 0.8), 0.35, rng() * TAU), 3));
    out.push({ path: route, seats: [startSeat, endSeat], dwell: startSeat ? 14 + rng() * 16 : 3 + rng() * 5, stalls: stallAt });
  }
  return out;
}
