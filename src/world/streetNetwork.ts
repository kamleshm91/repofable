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

const cache = new WeakMap<LayoutModel["roads"], RoadSegment[]>();

/**
 * The streets as they are driven, walked and drawn in the walk world: the layout's streets plus the ring road, with every street that
 * stops short of another (or of the ring) carried on to it. The layout itself is untouched.
 */
export function townStreets(layout: Pick<LayoutModel, "roads"> & Partial<Pick<LayoutModel, "bounds">>): RoadSegment[] {
  // Without bounds (a partial layout in a test) there is no ring to add.
  if (!layout.bounds) return joinedStreets(layout.roads);
  let hit = cache.get(layout.roads);
  if (!hit) {
    hit = joinedStreets(layout.roads.length > 0 ? [...layout.roads, ringRoad(layout.bounds)] : layout.roads);
    cache.set(layout.roads, hit);
  }
  return hit;
}

/** True for a street that closes on itself (the ring road). */
export const isClosed = (points: ReadonlyArray<{ x: number; z: number }>): boolean =>
  points.length > 3 && Math.hypot(points[0].x - points[points.length - 1].x, points[0].z - points[points.length - 1].z) < 1;
