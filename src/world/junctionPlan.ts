import { hash32 } from "@/lib/layout/random";
import { footpathOffset, roadProfile } from "@/lib/vehicles/profile";
import { signalLight, type Light } from "@/lib/vehicles/signals";
import type { LayoutModel, RoadSegment } from "@/types";
import { plazaRadius } from "./decor";
import { streetIndex, townStreets } from "./streetNetwork";

/**
 * The town's junctions as the walk world draws and drives them (D-089): where streets cross or one street meets another, which way
 * each arm leaves, and, at the busy ones, traffic lights with a zebra crossing and a stop line on every arm.
 *
 * A junction is signalled where two two-lane streets meet (width 10 or more: the main streets and the ring road), or at a crossroads on
 * one; a single-lane lane joining a main street at a T keeps the give-way rule. The arms split into two signal groups by
 * axis (the widest street's axis is group 0); the groups take turns, see `signalLight`. Pure and deterministic.
 */

export interface Arm {
  roadId: string;
  /** Unit direction from the junction out along the arm. */
  ux: number;
  uz: number;
  width: number;
  /** Signal group: 0 runs along the widest street's axis, 1 across it. */
  group: 0 | 1;
  /** Distance from the junction centre to the zebra's centre, the stop line, and the light pole beside the stop line. */
  zebra: number;
  stop: number;
  /** Length of the street from the junction to its next end or junction (lights and markings fit inside it). */
  room: number;
  /** Which kerb the light pole stands at: 1 the incoming traffic's right, -1 its left (where the right is crowded), 0 none. */
  pole: 1 | -1 | 0;
}

export interface TownJunction {
  id: string;
  x: number;
  z: number;
  arms: Arm[];
  kind: "cross" | "tee";
  signal: boolean;
  /** Seconds added to the clock, so neighbouring junctions do not all change at once. */
  offset: number;
}

/** Depth of a zebra crossing along its arm, and the clearance between it and the crossing street's carriageway. */
export const ZEBRA_DEPTH = 3.2;
/** How far beyond the stripes a townsperson still counts as crossing on the zebra (and waits for the lights). */
export const ZEBRA_REACH = 0.6;
const ZEBRA_GAP = 0.3;
const STOP_GAP = 0.9;
const MERGE = 6;
const ARM_MIN = 7;

/** The light pole of an arm: on the verge, to the right of the traffic coming in along it (which drives toward the junction). */
export function polePosition(j: TownJunction, a: Arm): { x: number; z: number; rotationY: number } {
  // Incoming traffic travels along -u; its right-hand side is (uz, -ux) in this frame (see sim.ts `place`).
  const side = (a.width / 2 + 0.55) * (a.pole || 1);
  return { x: j.x + a.ux * a.stop + a.uz * side, z: j.z + a.uz * a.stop - a.ux * side, rotationY: Math.atan2(a.ux, a.uz) };
}

/** The light an arm shows at time t (seconds of the scene clock). */
export const armLight = (j: TownJunction, a: Arm, t: number): Light => signalLight(a.group, t + j.offset);

interface Hit {
  x: number;
  z: number;
  roads: Set<number>;
}

function segDistance(x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }): number {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - (a.x + ex * t), z - (a.z + ez * t));
}

function insideLot(l: { x: number; z: number; width: number; length: number; rotationY: number }, x: number, z: number, pad: number): boolean {
  const dx = x - l.x;
  const dz = z - l.z;
  const reach = (l.width + l.length) / 2 + pad;
  if (Math.abs(dx) > reach || Math.abs(dz) > reach) return false;
  const c = Math.cos(l.rotationY);
  const s = Math.sin(l.rotationY);
  return Math.abs(dx * c - dz * s) < l.width / 2 + pad && Math.abs(dx * s + dz * c) < l.length / 2 + pad;
}

function crossing(a: { x: number; z: number }, b: { x: number; z: number }, c: { x: number; z: number }, d: { x: number; z: number }) {
  const rx = b.x - a.x;
  const rz = b.z - a.z;
  const sx = d.x - c.x;
  const sz = d.z - c.z;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - a.x) * sz - (c.z - a.z) * sx) / den;
  const u = ((c.x - a.x) * rz - (c.z - a.z) * rx) / den;
  // A little slack at the ends: joined streets end exactly on the other's centre line.
  if (t < -0.02 || t > 1.02 || u < -0.02 || u > 1.02) return null;
  return { x: a.x + rx * t, z: a.z + rz * t };
}

/** Arc position of the point of a polyline nearest to (x, z), with the polyline's cumulative lengths. */
function project(points: ReadonlyArray<{ x: number; z: number }>, x: number, z: number) {
  let best = Infinity;
  let at = 0;
  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len = Math.hypot(ex, ez);
    const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (len * len || 1)));
    const d = Math.hypot(x - (a.x + ex * t), z - (a.z + ez * t));
    if (d < best) {
      best = d;
      at = acc + len * t;
    }
    acc += len;
  }
  return { d: best, s: at, length: acc };
}

function pointAlong(points: ReadonlyArray<{ x: number; z: number }>, s: number): { x: number; z: number } {
  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (acc + len >= s || i === points.length - 1) {
      const t = len > 0 ? Math.min(1, Math.max(0, (s - acc) / len)) : 0;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    }
    acc += len;
  }
  return points[0];
}

const cache = new WeakMap<LayoutModel["roads"], TownJunction[]>();

/** Houses per signalled junction a town can have: below this a corner gives way. */
export const LOTS_PER_SIGNAL = 25;

export function planJunctions(layout: Pick<LayoutModel, "roads" | "bounds" | "lots" | "landmarks">): TownJunction[] {
  const hit = cache.get(layout.roads);
  if (hit) return hit;
  const out = buildJunctions(townStreets(layout).filter((r) => r.kind === "street"), layout);
  cache.set(layout.roads, out);
  return out;
}

function buildJunctions(streets: readonly RoadSegment[], layout: Pick<LayoutModel, "lots" | "landmarks">): TownJunction[] {
  const box = streets.map((r) => {
    const xs = r.points.map((p) => p.x);
    const zs = r.points.map((p) => p.z);
    return { x0: Math.min(...xs) - 1, x1: Math.max(...xs) + 1, z0: Math.min(...zs) - 1, z1: Math.max(...zs) + 1 };
  });
  // True when (x, z) is further than `pad` from every point of street ri's extent, so it cannot be within pad of the street.
  const outside = (ri: number, x: number, z: number, pad: number) => {
    const b = box[ri];
    return x < b.x0 + 1 - pad || x > b.x1 - 1 + pad || z < b.z0 + 1 - pad || z > b.z1 - 1 + pad;
  };
  const hits: Hit[] = [];
  // Crossing points bucketed by MERGE-sized cells: a new one merges with the first earlier one within MERGE, as a scan of all would.
  const hitCells = new Map<number, number[]>();
  const hk = (i: number, j: number) => i * 73856093 + j * 19349663;
  const add = (x: number, z: number, a: number, b: number) => {
    const ci = Math.floor(x / MERGE);
    const cj = Math.floor(z / MERGE);
    let first = -1;
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++) for (const hi of hitCells.get(hk(i, j)) ?? []) if ((first < 0 || hi < first) && Math.hypot(hits[hi].x - x, hits[hi].z - z) < MERGE) first = hi;
    if (first >= 0) {
      hits[first].roads.add(a);
      hits[first].roads.add(b);
    } else {
      const k = hk(ci, cj);
      (hitCells.get(k) ?? hitCells.set(k, []).get(k)!).push(hits.length);
      hits.push({ x, z, roads: new Set([a, b]) });
    }
  };
  // Candidate pairs from a grid of the streets' extents (every pair would be millions in a big town), in the same order as a full scan.
  const CELL_J = 64;
  const cells = new Map<number, number[]>();
  const ck = (i: number, j: number) => i * 73856093 + j * 19349663;
  box.forEach((bx, si) => {
    for (let i = Math.floor(bx.x0 / CELL_J); i <= Math.floor(bx.x1 / CELL_J); i++)
      for (let j = Math.floor(bx.z0 / CELL_J); j <= Math.floor(bx.z1 / CELL_J); j++) (cells.get(ck(i, j)) ?? cells.set(ck(i, j), []).get(ck(i, j))!).push(si);
  });
  const partners = (a: number): number[] => {
    const bx = box[a];
    const seen = new Set<number>();
    for (let i = Math.floor(bx.x0 / CELL_J); i <= Math.floor(bx.x1 / CELL_J); i++)
      for (let j = Math.floor(bx.z0 / CELL_J); j <= Math.floor(bx.z1 / CELL_J); j++) for (const b of cells.get(ck(i, j)) ?? []) if (b > a) seen.add(b);
    return [...seen].sort((p, q) => p - q);
  };
  for (let a = 0; a < streets.length; a++) {
    for (const b of partners(a)) {
      const A = box[a];
      const B = box[b];
      if (A.x1 < B.x0 || B.x1 < A.x0 || A.z1 < B.z0 || B.z1 < A.z0) continue;
      const pa = streets[a].points;
      const pb = streets[b].points;
      for (let i = 1; i < pa.length; i++) for (let k = 1; k < pb.length; k++) {
        const c = crossing(pa[i - 1], pa[i], pb[k - 1], pb[k]);
        if (c) add(c.x, c.z, a, b);
      }
    }
  }
  const square = layout.landmarks.find((l) => l.kind === "square");
  const plaza = square ? { x: square.x, z: square.z, r: plazaRadius(layout) } : null;
  const out: TownJunction[] = [];
  const nearStreets = streetIndex(streets);
  const widestStreet = Math.max(0, ...streets.map((r) => r.width));
  // Lots by grid cell (of their extent), for the pole test.
  const LOT_CELL = 32;
  const lotCells = new Map<number, Array<(typeof layout.lots)[number]>>();
  for (const l of layout.lots) {
    const r = (l.width + l.length) / 2 + 1;
    for (let i = Math.floor((l.x - r) / LOT_CELL); i <= Math.floor((l.x + r) / LOT_CELL); i++)
      for (let j = Math.floor((l.z - r) / LOT_CELL); j <= Math.floor((l.z + r) / LOT_CELL); j++) (lotCells.get(hk(i, j)) ?? lotCells.set(hk(i, j), []).get(hk(i, j))!).push(l);
  }
  const lotsNear = (x: number, z: number) => lotCells.get(hk(Math.floor(x / LOT_CELL), Math.floor(z / LOT_CELL))) ?? [];
  for (const h of hits) {
    // Arms: each street through the point leaves it one way or both, if it runs on for long enough.
    const raw: Array<{ roadId: string; ux: number; uz: number; width: number; room: number }> = [];
    for (const ri of h.roads) {
      const r = streets[ri];
      const p = project(r.points, h.x, h.z);
      for (const dir of [1, -1] as const) {
        const room = dir > 0 ? p.length - p.s : p.s;
        const loop = r.points.length > 3 && Math.hypot(r.points[0].x - r.points[r.points.length - 1].x, r.points[0].z - r.points[r.points.length - 1].z) < 1;
        if (room < ARM_MIN && !loop) continue;
        // The direction a few units out, so a curved street (the ring road's corners) points the way it really leaves.
        const ahead = loop ? pointAlong(r.points, (((p.s + dir * 6) % p.length) + p.length) % p.length) : pointAlong(r.points, p.s + dir * Math.min(6, room));
        const dx = ahead.x - h.x;
        const dz = ahead.z - h.z;
        const len = Math.hypot(dx, dz);
        if (len < 1e-6) continue;
        raw.push({ roadId: r.id, ux: dx / len, uz: dz / len, width: r.width, room: loop ? 999 : room });
      }
    }
    // Two streets meeting end to end in a straight line are one street, not a junction: drop arms that point the same way.
    const arms0 = raw.filter((a, i) => !raw.some((b, k) => k < i && a.ux * b.ux + a.uz * b.uz > 0.94));
    if (arms0.length < 3) continue;
    if (plaza && Math.hypot(h.x - plaza.x, h.z - plaza.z) < plaza.r + 14) continue;
    const widest = arms0.reduce((p, q) => (q.width > p.width ? q : p));
    const arms: Arm[] = arms0.map((a) => {
      const group: 0 | 1 = Math.abs(a.ux * widest.ux + a.uz * widest.uz) >= Math.SQRT1_2 ? 0 : 1;
      // At the mouth (D-092): the zebra starts just past the crossing street's carriageway, so it spans the line of that street's
      // footpaths and townspeople walking along them step straight onto it.
      let clear = 0;
      for (const b of arms0) {
        if (b === a) continue;
        const sin = Math.abs(a.ux * b.uz - a.uz * b.ux);
        if (sin > 0.35) clear = Math.max(clear, (roadProfile(b.width).carriage / 2 + ZEBRA_GAP) / sin);
      }
      const zebra = clear + ZEBRA_DEPTH / 2;
      return { roadId: a.roadId, ux: a.ux, uz: a.uz, width: a.width, group, zebra, stop: zebra + ZEBRA_DEPTH / 2 + STOP_GAP, room: a.room, pole: 1 as const };
    });
    // A pole needs clear verge: off every street (footpaths included) and out of every house; else the other kerb, else none.
    for (const a of arms) {
      const ok = (side: 1 | -1) => {
        const off = (a.width / 2 + 0.55) * side;
        const x = h.x + a.ux * a.stop + a.uz * off;
        const z = h.z + a.uz * a.stop - a.ux * off;
        return nearStreets.indices(x, z, widestStreet / 2 + 0.3).every((ri) => outside(ri, x, z, streets[ri].width / 2 + 0.3) || streets[ri].points.every((p, i) => i === 0 || segDistance(x, z, streets[ri].points[i - 1], p) > streets[ri].width / 2 + 0.3)) && !lotsNear(x, z).some((l) => insideLot(l, x, z, 0.4));
      };
      a.pole = ok(1) ? 1 : ok(-1) ? -1 : 0;
    }
    const id = `junction:${Math.round(h.x)}:${Math.round(h.z)}`;
    // Two main streets meet, or a crossroads on a main street: lights. A lane that joins a main street at a T gives way instead.
    const mains = new Set(arms.filter((a) => a.width >= 10).map((a) => a.roadId)).size;
    // Every zebra must lie on its own street, clear of the junction's other streets: a tangle where a joined street runs in at a slant
    // beside another (two junctions in one) keeps the give-way rule instead.
    const others = [...h.roads].map((ri) => streets[ri]);
    const clean = arms.every((a) => {
      const zx = h.x + a.ux * a.zebra;
      const zz = h.z + a.uz * a.zebra;
      const own = others.find((r) => r.id === a.roadId)!;
      // And the arm runs straight out that far (a street that bends just past the junction would put the stripes on the verge).
      const onOwn = [a.zebra, a.stop].every((d) => own.points.some((p, i) => i > 0 && segDistance(h.x + a.ux * d, h.z + a.uz * d, own.points[i - 1], p) < 0.4));
      // A street that carries straight on from this arm (two streets meeting end to end) shares its carriageway, and does not count.
      const along = (r: RoadSegment) => r.id === a.roadId || raw.some((b) => b.roadId === r.id && b.ux * a.ux + b.uz * a.uz > 0.94);
      return onOwn && others.every((r) => along(r) || r.points.every((p, i) => i === 0 || segDistance(zx, zz, r.points[i - 1], p) > roadProfile(r.width).carriage / 2 + 0.3));
    });
    // Walkers along every crossing street's footpath must meet the stripes: where a much narrower street crosses the same arm as a wide
    // one, its footpath ends short of the stripes (placed for the wide one), so the corner gives way instead.
    const reach = arms.every((a) =>
      arms.every((b) => {
        const sin = Math.abs(a.ux * b.uz - a.uz * b.ux);
        return b === a || b.roadId === a.roadId || sin < 0.7 || footpathOffset(b.width) / sin > a.zebra - ZEBRA_DEPTH / 2 - ZEBRA_REACH;
      }),
    );
    const signal = clean && reach && (mains >= 2 || (arms.length >= 4 && mains >= 1)) && arms.every((a) => a.room > a.stop + 1.5);
    out.push({ id, x: h.x, z: h.z, arms, kind: arms.length >= 4 ? "cross" : "tee", signal, offset: hash32(id) % 26 });
  }
  // A hamlet gives way at every corner; a town signals only as many junctions as its size warrants, the busiest first (most and widest
  // arms, ties by id), so a small repo is not a forest of lights and a big one keeps them where its main streets cross (D-096).
  const allowed = Math.floor(layout.lots.length / LOTS_PER_SIGNAL);
  const lit = out.filter((j) => j.signal);
  if (lit.length > allowed) {
    const weight = (j: TownJunction) => j.arms.reduce((t, a) => t + a.width, 0);
    lit.sort((p, q) => weight(q) - weight(p) || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
    for (const j of lit.slice(allowed)) j.signal = false;
  }
  return out.sort((p, q) => p.x - q.x || p.z - q.z);
}

/** Painted markings of the signalled junctions: zebra stripes across every arm and a stop line across its incoming lane. */
export function junctionMarks(junctions: readonly TownJunction[]): Array<{ x: number; z: number; length: number; width: number; angle: number }> {
  const out: Array<{ x: number; z: number; length: number; width: number; angle: number }> = [];
  for (const j of junctions) {
    if (!j.signal) continue;
    for (const a of j.arms) {
      const p = roadProfile(a.width);
      const angle = Math.atan2(a.ux, a.uz);
      // Across the arm: (uz, -ux) is the incoming traffic's right.
      const rx = a.uz;
      const rz = -a.ux;
      const cx = j.x + a.ux * a.zebra;
      const cz = j.z + a.uz * a.zebra;
      const n = Math.max(3, Math.floor((p.carriage - 0.3) / 1.1));
      for (let k = 0; k < n; k++) {
        const o = (k - (n - 1) / 2) * 1.1;
        out.push({ x: cx + rx * o, z: cz + rz * o, length: ZEBRA_DEPTH, width: 0.68, angle });
      }
      // The stop line spans the incoming lane: half the carriageway on a two-lane street, all of it on a single lane.
      const span = p.lanes === 2 ? p.carriage / 2 - 0.2 : p.carriage - 0.3;
      const off = p.lanes === 2 ? p.carriage / 4 : 0;
      const sx = j.x + a.ux * (a.stop - 0.3) + rx * off;
      const sz = j.z + a.uz * (a.stop - 0.3) + rz * off;
      out.push({ x: sx, z: sz, length: 0.6, width: span, angle });
    }
  }
  return out;
}

/** True where a centre-line dash would run into a signalled junction's markings. */
export function inJunctionBox(junctions: readonly TownJunction[], x: number, z: number): boolean {
  return junctions.some((j) => j.signal && Math.hypot(x - j.x, z - j.z) < Math.max(...j.arms.map((a) => a.stop)) + 0.6);
}

/** What the light poles block: a small square at the foot of each. */
export const poleFootprints = (junctions: readonly TownJunction[]) =>
  signalPoles(junctions).map((p) => ({ x: p.x, z: p.z, rotationY: p.rotationY, hw: 0.3, hd: 0.3, kind: "tree" as const }));

/** Every light pole of the town, with its junction and arm. */
export const signalPoles = (junctions: readonly TownJunction[]) =>
  junctions.filter((j) => j.signal).flatMap((j) => j.arms.filter((a) => a.pole !== 0).map((a) => ({ j, a, ...polePosition(j, a) })));

/** Keep-out discs round the light poles (stalls and parked vehicles stay clear). */
export const poleKeepOut = (junctions: readonly TownJunction[]) => signalPoles(junctions).map((p) => ({ x: p.x, z: p.z, r: 1.6 }));
