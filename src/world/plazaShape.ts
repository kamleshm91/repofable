import { hash32, mulberry32 } from "@/lib/layout/random";
import type { Landmark, LayoutModel } from "@/types";
import { plazaRadius } from "./decor";
import { townStreets } from "./streetNetwork";

/**
 * The town square's shape (D-108). The market has a field of its own, with streets round it (D-098); the square now fills that field
 * instead of sitting in it as a circle. Its edge is a rounded rectangle just inside the field, with a radius of its own at each corner,
 * and gently bowed sides: out towards the town's widest street that runs past it (the square opens to its main street), in or out a
 * little on the others. Seeded by the square, so every town has its own, and the same town always the same one.
 *
 * Pure and deterministic. Every inset of the shape is sampled with the same number of points in the same order, so two insets pair
 * up point by point (the kerb is the band between two of them).
 */

export interface Pt {
  x: number;
  z: number;
}

export interface PlazaShape {
  x: number;
  z: number;
  /** Half the field, inside its streets. */
  fieldHw: number;
  fieldHd: number;
  /** How far each side's base line is from the middle: +x, +z, −x, −z (the field less its verge and the room its bow pushes out). */
  ext: [number, number, number, number];
  /** Half the base rectangle across and along (the mean of opposite sides' extents). */
  hw: number;
  hd: number;
  /** Corner radii: (+x,+z), (−x,+z), (−x,−z), (+x,−z). */
  radii: [number, number, number, number];
  /** Side bows, outward positive: +x side, +z side, −x side, −z side. One arch (`arch`) and an S-wave (`wave`). */
  bows: Array<{ arch: number; wave: number }>;
  /** How far each side's bow pushes out past its base line at most (so the verge stays at least VERGE wide). */
  need: [number, number, number, number];
  /** The side that faces the widest street running past (its bow is outward), or −1. */
  front: number;
}

/** The strip of lawn between the footpath and the square's kerb, at its narrowest. */
export const VERGE = 0.8;
/** Points per side and per corner. */
const PER_SIDE = 28;
const PER_CORNER = 12;
/** Outward normals of the four sides, in order. */
const NORMALS: ReadonlyArray<Pt> = [
  { x: 1, z: 0 },
  { x: 0, z: 1 },
  { x: -1, z: 0 },
  { x: 0, z: -1 },
];

const cache = new WeakMap<object, Map<string, PlazaShape | null>>();

/** The town's squares (D-111): the market square first, then the neighbourhood squares. */
export const squaresOf = (layout: Pick<LayoutModel, "landmarks">): Landmark[] => layout.landmarks.filter((l) => l.kind === "square");

/** A square's shape; the market square's when none is named. */
export function plazaShape(layout: Pick<LayoutModel, "landmarks" | "lots" | "roads" | "bounds">, square?: Landmark): PlazaShape | null {
  const sq = square ?? layout.landmarks.find((l) => l.kind === "square");
  if (!sq) return null;
  const per = cache.get(layout) ?? cache.set(layout, new Map()).get(layout)!;
  if (per.has(sq.id)) return per.get(sq.id) ?? null;
  const s = build(layout, sq);
  per.set(sq.id, s);
  return s;
}

function build(layout: Pick<LayoutModel, "landmarks" | "lots" | "roads" | "bounds">, sq: Landmark): PlazaShape | null {
  // A layout from before the square had a field: a round square, as it was.
  if (!sq.width || !sq.length) {
    const r = plazaRadius(layout, sq);
    return { x: sq.x, z: sq.z, fieldHw: r, fieldHd: r, ext: [r, r, r, r], hw: r, hd: r, radii: [r, r, r, r], bows: NORMALS.map(() => ({ arch: 0, wave: 0 })), need: [0, 0, 0, 0], front: -1 };
  }
  const fieldHw = sq.width / 2;
  const fieldHd = sq.length / 2;
  const short = Math.min(fieldHw, fieldHd) * 2;
  const out = Math.min(2.4, Math.max(1, 0.045 * short));
  const rng = mulberry32(hash32(`${sq.id}#plaza`));
  // The widest street along each side, if any runs past it: that side bows out towards it.
  const widths = sideStreets(layout, sq.x, sq.z, fieldHw, fieldHd);
  const widest = Math.max(...widths);
  const front = widest > 0 ? widths.indexOf(widest) : -1;
  const bows = NORMALS.map((_, k) => {
    if (k === front) return { arch: out, wave: 0 };
    const len = (k % 2 === 0 ? fieldHd : fieldHw) * 2;
    // In by up to 5% of the side, or out a little; an S-wave on top, so no two sides read the same.
    const arch = (rng() * 1.6 - 1) * 0.05 * len;
    return { arch: Math.min(arch, out * 0.6), wave: (rng() - 0.5) * 0.04 * len };
  });
  // Each side keeps back only the room its own bow pushes out, so the paving runs as near the footpath as the verge allows.
  const need = bows.map((b) => Math.max(0, ...Array.from({ length: 33 }, (_, i) => bowAt(b, i / 32)))) as PlazaShape["need"];
  const ext = [fieldHw - VERGE - need[0], fieldHd - VERGE - need[1], fieldHw - VERGE - need[2], fieldHd - VERGE - need[3]] as PlazaShape["ext"];
  const hw = (ext[0] + ext[2]) / 2;
  const hd = (ext[1] + ext[3]) / 2;
  const half = Math.min(hw, hd);
  // Corners: one big round (a garden corner), one tight, two between, in a seeded order round the square.
  const fractions = [0.44, 0.17, 0.3, 0.24].map((f) => f + (rng() - 0.5) * 0.06);
  const turn = Math.floor(rng() * 4);
  const radii = [0, 1, 2, 3].map((i) => Math.max(2.5, fractions[(i + turn) % 4] * half)) as PlazaShape["radii"];
  return { x: sq.x, z: sq.z, fieldHw, fieldHd, ext, hw, hd, radii, bows, need, front };
}

/** A side's bow at t (0 to 1 along its straight part): its arch and S-wave. */
const bowAt = (b: { arch: number; wave: number }, t: number): number => b.arch * Math.sin(Math.PI * t) + b.wave * Math.sin(2 * Math.PI * t);

/** Widest street running past each side of the field (0 where none does): one within a few units, off the side's corners. */
export function sideStreets(layout: Pick<LayoutModel, "landmarks" | "lots" | "roads" | "bounds">, cx: number, cz: number, fhw: number, fhd: number): number[] {
  const out = [0, 0, 0, 0];
  for (const road of townStreets(layout as LayoutModel)) {
    if (road.kind === "bridge") continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
      for (let k = 0; k <= n; k++) {
        const x = a.x + ((b.x - a.x) * k) / n - cx;
        const z = a.z + ((b.z - a.z) * k) / n - cz;
        const reach = road.width / 2 + 3;
        if (Math.abs(z) < fhd * 0.8 && x > fhw - 1 && x < fhw + reach) out[0] = Math.max(out[0], road.width);
        if (Math.abs(x) < fhw * 0.8 && z > fhd - 1 && z < fhd + reach) out[1] = Math.max(out[1], road.width);
        if (Math.abs(z) < fhd * 0.8 && -x > fhw - 1 && -x < fhw + reach) out[2] = Math.max(out[2], road.width);
        if (Math.abs(x) < fhw * 0.8 && -z > fhd - 1 && -z < fhd + reach) out[3] = Math.max(out[3], road.width);
      }
    }
  }
  return out;
}

/**
 * The square's edge moved `inset` inwards (negative: outwards), as a closed loop of points, counter-clockwise seen from above with +z
 * up the page (x right): side 0 (+x), corner 0, side 1 (+z), corner 1 … Always 4·(PER_SIDE + PER_CORNER) points.
 */
export function plazaOutline(s: PlazaShape, inset: number): Pt[] {
  const [e, n, w, so] = s.ext.map((v) => v - inset);
  const r = s.radii.map((v) => Math.min(Math.max(v - inset, 0.4), Math.min(e + w, n + so) / 2 - 0.01));
  // Corner centres, in the same order as the radii.
  const c: Pt[] = [
    { x: e - r[0], z: n - r[0] },
    { x: -w + r[1], z: n - r[1] },
    { x: -w + r[2], z: -so + r[2] },
    { x: e - r[3], z: -so + r[3] },
  ];
  const pts: Pt[] = [];
  for (let k = 0; k < 4; k++) {
    // Side k runs from the end of corner k−1's arc to the start of corner k's.
    const prev = (k + 3) % 4;
    const n = NORMALS[k];
    const from = { x: c[prev].x + n.x * r[prev], z: c[prev].z + n.z * r[prev] };
    const to = { x: c[k].x + n.x * r[k], z: c[k].z + n.z * r[k] };
    const bow = s.bows[k];
    for (let i = 0; i < PER_SIDE; i++) {
      const t = i / PER_SIDE;
      const off = bowAt(bow, t);
      pts.push({ x: s.x + from.x + (to.x - from.x) * t + n.x * off, z: s.z + from.z + (to.z - from.z) * t + n.z * off });
    }
    // Corner k: from side k's normal round to side k+1's.
    const a0 = Math.atan2(n.z, n.x);
    for (let j = 0; j < PER_CORNER; j++) {
      const a = a0 + ((Math.PI / 2) * j) / PER_CORNER;
      pts.push({ x: s.x + c[k].x + Math.cos(a) * r[k], z: s.z + c[k].z + Math.sin(a) * r[k] });
    }
  }
  return pts;
}

/** Which corner (0 to 3) or side a point of an outline belongs to, by its index. */
export const outlinePart = (i: number): { side: number; corner: number } => {
  const per = PER_SIDE + PER_CORNER;
  const k = Math.floor(i / per) % 4;
  return i % per < PER_SIDE ? { side: k, corner: -1 } : { side: -1, corner: k };
};

/** Signed distance from a point to a closed loop: negative inside. */
export function loopDistance(loop: readonly Pt[], x: number, z: number): number {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const a = loop[j];
    const b = loop[i];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
    best = Math.min(best, segDist(x, z, a, b));
  }
  return inside ? -best : best;
}

export function segDist(x: number, z: number, a: Pt, b: Pt): number {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - a.x - ex * t, z - a.z - ez * t);
}

/** Running length round a closed loop: `at[i]` is the distance to point i, `total` the whole way round. */
export function loopLengths(loop: readonly Pt[]): { at: number[]; total: number } {
  const at: number[] = [];
  let total = 0;
  for (let i = 0; i < loop.length; i++) {
    at.push(total);
    const b = loop[(i + 1) % loop.length];
    total += Math.hypot(b.x - loop[i].x, b.z - loop[i].z);
  }
  return { at, total };
}

/** The point `s` along a closed loop, with its inward normal (the loop runs counter-clockwise, so inward is to the left). */
export function pointAlong(loop: readonly Pt[], lengths: { at: number[]; total: number }, s: number): Pt & { nx: number; nz: number } {
  const u = ((s % lengths.total) + lengths.total) % lengths.total;
  let lo = 0;
  let hi = loop.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lengths.at[mid] <= u) lo = mid;
    else hi = mid - 1;
  }
  const a = loop[lo];
  const b = loop[(lo + 1) % loop.length];
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const t = (u - lengths.at[lo]) / len;
  const tx = (b.x - a.x) / len;
  const tz = (b.z - a.z) / len;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, nx: -tz, nz: tx };
}

/** Where along a closed loop the point nearest (x, z) is. */
export function nearestAlong(loop: readonly Pt[], lengths: { at: number[]; total: number }, x: number, z: number): number {
  let best = Infinity;
  let s = 0;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const l2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / l2));
    const d = Math.hypot(x - a.x - ex * t, z - a.z - ez * t);
    if (d < best) {
      best = d;
      s = lengths.at[i] + t * Math.sqrt(l2);
    }
  }
  return s;
}

/** Distance from (cx, cz) to a closed loop along the direction (dx, dz), or Infinity if the ray misses it. */
export function rayToLoop(loop: readonly Pt[], cx: number, cz: number, dx: number, dz: number): number {
  let best = Infinity;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((a.x - cx) * ez - (a.z - cz) * ex) / den;
    const u = ((a.x - cx) * dz - (a.z - cz) * dx) / den;
    if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t);
  }
  return best;
}

/** True where a disc of radius r reaches into any square's field (a round square's disc, for an older layout). */
export function inSquareField(layout: Pick<LayoutModel, "landmarks" | "lots">, x: number, z: number, r: number): boolean {
  for (const sq of layout.landmarks) {
    if (sq.kind !== "square") continue;
    if (sq.width && sq.length) {
      if (Math.abs(x - sq.x) < sq.width / 2 + r && Math.abs(z - sq.z) < sq.length / 2 + r) return true;
    } else if (Math.hypot(x - sq.x, z - sq.z) < plazaRadius(layout, sq) + r) return true;
  }
  return false;
}
