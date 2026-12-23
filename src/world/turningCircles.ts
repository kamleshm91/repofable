import { roadProfile } from "@/lib/vehicles/profile";
import type { LayoutModel } from "@/types";
import { distToStreet, isClosed, streetIndex, townStreets } from "./streetNetwork";
import { plazaRadius } from "./decor";
import { inSquareField } from "./plazaShape";
import { isOnIsland, planIsland } from "./island";
import { fitBuildingsToStreets } from "./walk/buildingFit";
import { buildingFootprints } from "./walk/footprints";

/*
 * Turning circles (D-095): where a street stops short of every other street, a round paved bulb past its end, with a planter in the
 * middle, so traffic can turn round as it would in a real cul-de-sac instead of spinning on the spot. Vehicles drive round the planter
 * keeping it on their left (see `circleUturn` in the vehicle sim). Pure and deterministic.
 */

type Point = { x: number; z: number };

export interface TurningCircle {
  id: string;
  roadId: string;
  /** Centre of the bulb and its planter. */
  x: number;
  z: number;
  /** The street's end, and the way it points (out of the street, into the bulb). */
  ex: number;
  ez: number;
  ux: number;
  uz: number;
  /** The street's width, for its footpaths. */
  width: number;
  /** Radius vehicles drive round at, the paved carriageway, the outer edge of the footpath, and the planter. */
  drive: number;
  carriage: number;
  outer: number;
  planter: number;
}

/** How a turning circle is sized. The drive radius leaves room for the widest vehicle (half width 1.9) on both sides. */
export const TURN = { drive: 5.2, planter: 1.8, widest: 1.9 } as const;

/** Street ends that meet no other street (a dead end): the end, its direction and the street. */
export function deadEnds(streets: ReadonlyArray<Pick<LayoutModel["roads"][number], "id" | "kind" | "points" | "width">>): Array<{ roadId: string; width: number; end: Point; ux: number; uz: number; atStart: boolean }> {
  const drivable = streets.filter((r) => r.kind === "street" && r.points.length >= 2);
  const out: Array<{ roadId: string; width: number; end: Point; ux: number; uz: number; atStart: boolean }> = [];
  const near = streetIndex(drivable);
  const widest = Math.max(0, ...drivable.map((r) => r.width));
  for (const road of drivable) {
    if (isClosed(road.points)) continue;
    const n = road.points.length;
    for (const atStart of [true, false]) {
      const end = atStart ? road.points[0] : road.points[n - 1];
      const prev = atStart ? road.points[1] : road.points[n - 2];
      const len = Math.hypot(end.x - prev.x, end.z - prev.z);
      if (len < 1e-6) continue;
      // The same test the road graph uses for a T: an end within the other street's half width (and a little) meets it.
      if (near(end.x, end.z, widest / 2 + 1.5).some((o) => o !== road && distToStreet(o, end.x, end.z) < o.width / 2 + 1.5)) continue;
      out.push({ roadId: road.id, width: road.width, end, ux: (end.x - prev.x) / len, uz: (end.z - prev.z) / len, atStart });
    }
  }
  return out;
}

const lotHit = (l: Pick<LayoutModel["lots"][number], "x" | "z" | "width" | "length" | "rotationY">, x: number, z: number, r: number) => {
  const dx = x - l.x;
  const dz = z - l.z;
  const c = Math.cos(l.rotationY);
  const s = Math.sin(l.rotationY);
  const lx = Math.max(Math.abs(dx * c - dz * s) - l.width / 2, 0);
  const lz = Math.max(Math.abs(dx * s + dz * c) - l.length / 2, 0);
  return lx * lx + lz * lz < r * r;
};

type CircleLayout = Pick<LayoutModel, "roads" | "lots" | "landmarks"> & Partial<Pick<LayoutModel, "bounds">>;
const cache = new WeakMap<LayoutModel["lots"], TurningCircle[]>();

/**
 * A turning circle at every dead end with room for one: the whole bulb, footpath included, on the island, clear of every house (its
 * drawn footprint, which may overhang the plot) with a step to spare, of every other street, of the square and of the other circles.
 * It depends on the layout alone, and the scenery planners give way to it: decoration, yard planting, signs and street furniture leave
 * the bulb clear, and stalls, paddocks and parked carts keep out of it. Cached per layout. A layout without bounds (a partial one in a
 * test) has none.
 */
export function planTurningCircles(layout: CircleLayout): TurningCircle[] {
  const hit = cache.get(layout.lots);
  if (hit) return hit;
  const out = layout.bounds ? buildCircles(layout, layout.bounds) : [];
  cache.set(layout.lots, out);
  return out;
}

function buildCircles(layout: CircleLayout, bounds: LayoutModel["bounds"]): TurningCircle[] {
  fitBuildingsToStreets(layout);
  const island = planIsland(bounds, 0);
  const houses = buildingFootprints(layout.lots, layout.landmarks.find((l) => l.kind === "town_hall")?.refId);
  const streets = townStreets(layout).filter((r) => r.kind === "street");
  const square = layout.landmarks.find((l) => l.kind === "square");
  const plaza = square ? { x: square.x, z: square.z, r: plazaRadius({ lots: layout.lots, landmarks: layout.landmarks }) } : null;
  const out: TurningCircle[] = [];
  const nearStreets = streetIndex(streets);
  const widest = Math.max(0, ...streets.map((r) => r.width));
  const reach = (b: { x: number; z: number; r: number }, x: number, z: number, r: number) => Math.abs(b.x - x) < b.r + r && Math.abs(b.z - z) < b.r + r;
  const lotDiscs = layout.lots.map((l) => ({ l, x: l.x, z: l.z, r: Math.hypot(l.width, l.length) / 2 }));
  const houseDiscs = houses.map((h) => ({ h, x: h.x, z: h.z, r: Math.hypot(h.hw, h.hd) }));
  for (const d of deadEnds(streets)) {
    const walk = roadProfile(d.width).walk;
    const carriage = TURN.drive + TURN.widest + 0.4;
    const outer = carriage + walk;
    const x = d.end.x + d.ux * TURN.drive;
    const z = d.end.z + d.uz * TURN.drive;
    if (plaza && inSquareField({ lots: layout.lots, landmarks: layout.landmarks }, x, z, outer + 2)) continue;
    let ok = true;
    for (let k = 0; k < 12 && ok; k++) {
      const a = (k / 12) * Math.PI * 2;
      ok = isOnIsland(island, x + Math.cos(a) * (outer + 1), z + Math.sin(a) * (outer + 1));
    }
    if (!ok) continue;
    if (lotDiscs.some((b) => reach(b, x, z, outer + 0.3) && lotHit(b.l, x, z, outer + 0.3))) continue;
    if (houseDiscs.some((b) => reach(b, x, z, outer + 1.5) && lotHit({ x: b.h.x, z: b.h.z, width: b.h.hw * 2, length: b.h.hd * 2, rotationY: b.h.rotationY }, x, z, outer + 1.5))) continue;
    if (nearStreets(x, z, widest / 2 + outer + 0.5).some((o) => o.id !== d.roadId && distToStreet(o, x, z) < o.width / 2 + outer + 0.5)) continue;
    // Clear of the circles already placed (two dead ends facing each other across a gap).
    if (out.some((c) => Math.hypot(c.x - x, c.z - z) < c.outer + outer + 1)) continue;
    out.push({ id: `turn:${d.roadId}:${d.atStart ? 0 : 1}`, roadId: d.roadId, x, z, ex: d.end.x, ez: d.end.z, ux: d.ux, uz: d.uz, width: d.width, drive: TURN.drive, carriage, outer, planter: TURN.planter });
  }
  return out;
}

/** True where a disc of radius r touches a turning circle's paving: what parked vehicles and props keep out of. */
export function circleKeepOut(circles: readonly TurningCircle[]): (x: number, z: number, r: number) => boolean {
  if (circles.length === 0) return () => false;
  return (x, z, r) => circles.some((c) => Math.hypot(x - c.x, z - c.z) < c.outer + r);
}

/** The turning circles of a layout as keep-out discs, for planners that take a list of them. */
export const circleDiscs = (circles: readonly TurningCircle[]) => circles.map((c) => ({ x: c.x, z: c.z, r: c.outer }));
