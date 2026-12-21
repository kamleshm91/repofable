export interface Pt {
  x: number;
  z: number;
}

/** An oriented rectangle. `rotationY` follows three.js: local +z maps to (sin, cos) in world x,z. */
export interface Obb {
  x: number;
  z: number;
  w: number; // along local x
  l: number; // along local z
  rotationY: number;
}

export function obbAxes(o: Obb): [Pt, Pt] {
  const s = Math.sin(o.rotationY);
  const c = Math.cos(o.rotationY);
  return [
    { x: c, z: -s }, // local x
    { x: s, z: c }, // local z
  ];
}

export function obbCorners(o: Obb): Pt[] {
  const [ax, az] = obbAxes(o);
  const hw = o.w / 2;
  const hl = o.l / 2;
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sz]) => ({ x: o.x + ax.x * hw * sx + az.x * hl * sz, z: o.z + ax.z * hw * sx + az.z * hl * sz }));
}

export function obbRadius(o: Obb): number {
  return Math.hypot(o.w, o.l) / 2;
}

export function toLocal(o: Obb, p: Pt): Pt {
  const [ax, az] = obbAxes(o);
  const dx = p.x - o.x;
  const dz = p.z - o.z;
  return { x: dx * ax.x + dz * ax.z, z: dx * az.x + dz * az.z };
}

export const pointInObb = (o: Obb, p: Pt, margin = 0): boolean => {
  const q = toLocal(o, p);
  return Math.abs(q.x) <= o.w / 2 + margin && Math.abs(q.z) <= o.l / 2 + margin;
};

/** Separating axis test. `gap` > 0 asks whether the rectangles come closer than `gap`. */
export function obbOverlap(a: Obb, b: Obb, gap = 0): boolean {
  const ca = obbCorners(a);
  const cb = obbCorners(b);
  const axes = [...obbAxes(a), ...obbAxes(b)];
  for (const ax of axes) {
    let a0 = Infinity;
    let a1 = -Infinity;
    let b0 = Infinity;
    let b1 = -Infinity;
    for (const p of ca) {
      const d = p.x * ax.x + p.z * ax.z;
      a0 = Math.min(a0, d);
      a1 = Math.max(a1, d);
    }
    for (const p of cb) {
      const d = p.x * ax.x + p.z * ax.z;
      b0 = Math.min(b0, d);
      b1 = Math.max(b1, d);
    }
    if (a1 + gap <= b0 || b1 + gap <= a0) return false;
  }
  return true;
}

export function pointSegment(p: Pt, a: Pt, b: Pt): { dist: number; t: number } {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2));
  return { dist: Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t)), t };
}

export function segSeg(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Smallest distance between a segment and a rectangle (0 when they touch or cross). */
export function segmentObbDistance(a: Pt, b: Pt, o: Obb): number {
  if (pointInObb(o, a) || pointInObb(o, b)) return 0;
  const c = obbCorners(o);
  let best = Infinity;
  for (let i = 0; i < 4; i++) {
    const p = c[i];
    const q = c[(i + 1) % 4];
    if (segSeg(a, b, p, q)) return 0;
    best = Math.min(best, pointSegment(p, a, b).dist, pointSegment(a, p, q).dist, pointSegment(b, p, q).dist);
  }
  return best;
}

/** Distance from a point to a rectangle (0 inside). */
export function pointObbDistance(o: Obb, p: Pt): number {
  const q = toLocal(o, p);
  const dx = Math.max(Math.abs(q.x) - o.w / 2, 0);
  const dz = Math.max(Math.abs(q.z) - o.l / 2, 0);
  return Math.hypot(dx, dz);
}

export function polylineLength(pts: readonly Pt[]): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  return s;
}

/** Closest approach of a point to a polyline: distance, and arc-length position along it. */
export function pointPolyline(p: Pt, pts: readonly Pt[]): { dist: number; s: number } {
  let best = { dist: Infinity, s: 0 };
  let run = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    const r = pointSegment(p, pts[i - 1], pts[i]);
    if (r.dist < best.dist) best = { dist: r.dist, s: run + r.t * seg };
    run += seg;
  }
  return best;
}

/** Uniform spatial hash for broad-phase queries. */
export class SpatialHash<T> {
  private cells = new Map<number, T[]>();
  constructor(private cell: number) {}
  private key(cx: number, cz: number) {
    return (cx + 100000) * 200003 + (cz + 100000);
  }
  insert(item: T, x0: number, z0: number, x1: number, z1: number): void {
    for (let cx = Math.floor(x0 / this.cell); cx <= Math.floor(x1 / this.cell); cx++) {
      for (let cz = Math.floor(z0 / this.cell); cz <= Math.floor(z1 / this.cell); cz++) {
        const k = this.key(cx, cz);
        const list = this.cells.get(k);
        if (list) list.push(item);
        else this.cells.set(k, [item]);
      }
    }
  }
  query(x0: number, z0: number, x1: number, z1: number): Set<T> {
    const out = new Set<T>();
    for (let cx = Math.floor(x0 / this.cell); cx <= Math.floor(x1 / this.cell); cx++) {
      for (let cz = Math.floor(z0 / this.cell); cz <= Math.floor(z1 / this.cell); cz++) {
        const list = this.cells.get(this.key(cx, cz));
        if (list) for (const i of list) out.add(i);
      }
    }
    return out;
  }
}
