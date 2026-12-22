import { joinedStreets } from "@/lib/vehicles/join";
import type { LayoutModel, RoadSegment } from "@/types";

/** The ring road runs this far outside the town's rectangle (centre line), as wide as a main street, with tight rounded corners. */
export const RING_OFFSET = 12;
export const RING_WIDTH = 14;
const RING_CORNER = 18;
const ARC_STEPS = 6;

/**
 * A closed street round the whole town, just outside its rectangle (the island leaves room for it, see `planIsland`). Every street that
 * stops at the town's edge is carried on to it by `joinStreets`, so there is no open end at the edge: traffic and townspeople can go
 * round the town and come back in on any street. The polyline starts and ends at the same point (a loop).
 */
export function ringRoad(bounds: LayoutModel["bounds"]): RoadSegment {
  const a = bounds.width / 2 + RING_OFFSET;
  const b = bounds.depth / 2 + RING_OFFSET;
  const r = Math.min(RING_CORNER, a, b);
  const points: Array<{ x: number; z: number }> = [{ x: 0, z: b }];
  // Corners clockwise seen from above with +z south: south-west, north-west, north-east, south-east.
  const corners: Array<[number, number, number]> = [
    [-a + r, b - r, Math.PI / 2],
    [-a + r, -b + r, Math.PI],
    [a - r, -b + r, (Math.PI * 3) / 2],
    [a - r, b - r, 0],
  ];
  for (const [cx, cz, start] of corners) {
    for (let k = 0; k <= ARC_STEPS; k++) {
      const t = start + (k / ARC_STEPS) * (Math.PI / 2);
      points.push({ x: cx + Math.cos(t) * r, z: cz + Math.sin(t) * r });
    }
  }
  points.push({ x: 0, z: b });
  return { id: "ring-road", kind: "street", points: points.map((p) => ({ x: Math.round(p.x * 1000) / 1000, z: Math.round(p.z * 1000) / 1000 })), width: RING_WIDTH };
}

const withLots = new WeakMap<LayoutModel["roads"], RoadSegment[]>();
const withoutLots = new WeakMap<LayoutModel["roads"], RoadSegment[]>();

/**
 * The streets as they are driven, walked and drawn in the walk world: the layout's streets plus the ring road, with every street that
 * stops short of another (or of the ring) carried on to it. The layout itself is untouched.
 */
export function townStreets(layout: Pick<LayoutModel, "roads"> & Partial<Pick<LayoutModel, "bounds" | "lots">>): RoadSegment[] {
  const blocked = layout.lots ? lotBlocker(layout.lots) : undefined;
  // Without bounds (a partial layout in a test) there is no ring to add.
  if (!layout.bounds) return joinedStreets(layout.roads, blocked);
  // Kept apart: a call without the houses (a partial layout) must not hand its unchecked joins to one with them.
  const cache = layout.lots ? withLots : withoutLots;
  let hit = cache.get(layout.roads);
  if (!hit) {
    hit = joinedStreets(layout.roads.length > 0 ? [...layout.roads, ringRoad(layout.bounds)] : layout.roads, blocked);
    cache.set(layout.roads, hit);
  }
  return hit;
}

/** True for a street that closes on itself (the ring road). */
export const isClosed = (points: ReadonlyArray<{ x: number; z: number }>): boolean =>
  points.length > 3 && Math.hypot(points[0].x - points[points.length - 1].x, points[0].z - points[points.length - 1].z) < 1;

type Lot = LayoutModel["lots"][number];

/** True where a disc of radius r touches a house's lot (with half a unit to spare): what a carried-on street must not cross. */
function lotBlocker(lots: readonly Lot[]): (x: number, z: number, r: number) => boolean {
  // Bucketed in a grid, so a check near a few houses does not test every house in a big town.
  const CELL = 24;
  const grid = new Map<number, Lot[]>();
  const cell = (i: number, j: number) => i * 73856093 + j * 19349663;
  for (const l of lots) {
    const reach = Math.hypot(l.width, l.length) / 2;
    for (let i = Math.floor((l.x - reach) / CELL); i <= Math.floor((l.x + reach) / CELL); i++)
      for (let j = Math.floor((l.z - reach) / CELL); j <= Math.floor((l.z + reach) / CELL); j++) {
        const k = cell(i, j);
        (grid.get(k) ?? grid.set(k, []).get(k)!).push(l);
      }
  }
  const hits = (l: Lot, x: number, z: number, pad: number) => {
    const dx = x - l.x;
    const dz = z - l.z;
    const c = Math.cos(l.rotationY);
    const s = Math.sin(l.rotationY);
    return Math.abs(dx * c - dz * s) < l.width / 2 + pad && Math.abs(dx * s + dz * c) < l.length / 2 + pad;
  };
  return (x, z, r) => {
    const pad = r + 0.5;
    for (let i = Math.floor((x - pad) / CELL); i <= Math.floor((x + pad) / CELL); i++)
      for (let j = Math.floor((z - pad) / CELL); j <= Math.floor((z + pad) / CELL); j++)
        for (const l of grid.get(cell(i, j)) ?? []) if (hits(l, x, z, pad)) return true;
    return false;
  };
}

const segDist = (x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) => {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - (a.x + ex * t), z - (a.z + ez * t));
};

/** Distance from a point to a street's centre line. */
export const distToStreet = (r: Pick<RoadSegment, "points">, x: number, z: number): number => {
  let best = Infinity;
  for (let i = 1; i < r.points.length; i++) best = Math.min(best, segDist(x, z, r.points[i - 1], r.points[i]));
  return best;
};

/**
 * The streets near a point, from a grid of their segments' extents: so a test against "every street" in a big town looks at a handful.
 * `near(x, z, r)` returns each street with a segment within about r of (x, z) (a superset: callers still measure the distance).
 */
export function streetIndex<T extends Pick<RoadSegment, "points" | "width">>(streets: readonly T[], cell = 32): (x: number, z: number, r: number) => T[] {
  const grid = new Map<number, number[]>();
  const key = (i: number, j: number) => i * 73856093 + j * 19349663;
  streets.forEach((st, si) => {
    for (let k = 1; k < st.points.length; k++) {
      const a = st.points[k - 1];
      const b = st.points[k];
      const pad = st.width / 2;
      for (let i = Math.floor((Math.min(a.x, b.x) - pad) / cell); i <= Math.floor((Math.max(a.x, b.x) + pad) / cell); i++)
        for (let j = Math.floor((Math.min(a.z, b.z) - pad) / cell); j <= Math.floor((Math.max(a.z, b.z) + pad) / cell); j++) {
          const kk = key(i, j);
          const list = grid.get(kk) ?? grid.set(kk, []).get(kk)!;
          if (list[list.length - 1] !== si) list.push(si);
        }
    }
  });
  return (x, z, r) => {
    const seen = new Set<number>();
    for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++)
      for (let j = Math.floor((z - r) / cell); j <= Math.floor((z + r) / cell); j++) for (const si of grid.get(key(i, j)) ?? []) seen.add(si);
    return [...seen].sort((p, q) => p - q).map((si) => streets[si]);
  };
}

/**
 * Does an oriented box (a parked cart, a board) reach onto a street, footpaths included, plus `pad`? Checked on a grid over the box,
 * so a long cart's ends count as well as its middle.
 */
export function boxOnStreet(box: { x: number; z: number; hw: number; hd: number; rotationY: number }, streets: readonly Pick<RoadSegment, "points" | "width">[], pad = 0): boolean {
  const c = Math.cos(box.rotationY);
  const s = Math.sin(box.rotationY);
  const reach = Math.hypot(box.hw, box.hd);
  for (const r of streets) {
    if (distToStreet(r, box.x, box.z) > r.width / 2 + pad + reach) continue;
    for (let i = 0; i <= 4; i++) for (let k = 0; k <= 4; k++) {
      const lx = -box.hw + (box.hw * i) / 2;
      const lz = -box.hd + (box.hd * k) / 2;
      if (distToStreet(r, box.x + lx * c + lz * s, box.z - lx * s + lz * c) < r.width / 2 + pad) return true;
    }
  }
  return false;
}

/**
 * Where a vehicle left standing on a street pulls over to (D-090): the verge beyond the footpath on the side it was nearer to (or the
 * other side, or a few units along), turned along the street the way it was heading, clear of every street and of anything solid.
 * Null when it is not on a street (it stays where it is) or there is no clear verge nearby.
 */
export function kerbPose(
  streets: readonly Pick<RoadSegment, "points" | "width" | "kind">[],
  x: number,
  z: number,
  heading: number,
  halfWidth: number,
  length: number,
  solid: (x: number, z: number, r: number) => boolean = () => false,
): { x: number; z: number; heading: number } | null {
  let road: (typeof streets)[number] | null = null;
  let best = Infinity;
  for (const r of streets) {
    if (r.kind === "path" || r.kind === "bridge") continue;
    const d = distToStreet(r, x, z);
    if (d < r.width / 2 + halfWidth && d - r.width / 2 < best) {
      best = d - r.width / 2;
      road = r;
    }
  }
  if (!road) return null;
  // The nearest point of its centre line and the street's direction there.
  let q = road.points[0];
  let tx = 1;
  let tz = 0;
  let bd = Infinity;
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1];
    const b = road.points[i];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len = Math.hypot(ex, ez) || 1;
    const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (len * len)));
    const px = a.x + ex * t;
    const pz = a.z + ez * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < bd) {
      bd = d;
      q = { x: px, z: pz };
      tx = ex / len;
      tz = ez / len;
    }
  }
  // Facing the way it was going.
  if (tx * Math.sin(heading) + tz * Math.cos(heading) < 0) {
    tx = -tx;
    tz = -tz;
  }
  const nx = -tz;
  const nz = tx;
  const near = (x - q.x) * nx + (z - q.z) * nz >= 0 ? 1 : -1;
  const off = road.width / 2 + halfWidth + 0.5;
  const h = Math.atan2(tx, tz);
  for (const along of [0, 4, -4, 8, -8, 12]) {
    for (const side of [near, -near]) {
      const px = q.x + nx * off * side + tx * along;
      const pz = q.z + nz * off * side + tz * along;
      if (boxOnStreet({ x: px, z: pz, hw: halfWidth, hd: length / 2, rotationY: h }, streets.filter((r) => r.kind !== "path" && r.kind !== "bridge"), 0.1)) continue;
      if (solid(px, pz, halfWidth + 0.2) || solid(px + tx * (length / 2 - halfWidth), pz + tz * (length / 2 - halfWidth), halfWidth) || solid(px - tx * (length / 2 - halfWidth), pz - tz * (length / 2 - halfWidth), halfWidth)) continue;
      return { x: px, z: pz, heading: h };
    }
  }
  return null;
}
