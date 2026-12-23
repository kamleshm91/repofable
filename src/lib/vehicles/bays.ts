import { hash32 } from "@/lib/layout/random";
import type { ParkingPad } from "./parking";
import { pointAt } from "./routes";
import { fitsRoute, type VehicleWorld } from "./sim";
import { KINDS, type ParkedSpec, type Pt, type VehicleKind } from "./types";

/*
 * Parking bays as places that fill and empty (D-105): the lay-bys and car parks of D-099 cut into their bays, which vehicle stands in
 * each, and the pure choices the town makes with them: which parked vehicle a townsperson goes to borrow, where a driver pulls in, and
 * how a vehicle leaving a bay joins the traffic. Pure; choices are hashed from the bay ids and a tick, never Math.random.
 */

export interface Bay {
  /** `parked:<pad id>:<index>`, the id `planParking` gives the vehicle first parked there. */
  id: string;
  pad: string;
  kind: ParkingPad["kind"];
  x: number;
  z: number;
  /** A vehicle's heading when it stands in the bay (it may also stand turned round). */
  rotationY: number;
  /** Where a driver gets in and out: beside the bay on the street side, on the footpath's outer edge. */
  door: Pt;
  /** The longest vehicle the bay holds. */
  fits: number;
}

/** Every bay of every pad, in pad order. */
export function planBays(pads: readonly ParkingPad[]): Bay[] {
  const out: Bay[] = [];
  for (const pad of pads) {
    const tx = Math.sin(pad.angle);
    const tz = Math.cos(pad.angle);
    for (let i = 0; i < pad.bays; i++) {
      const u = (i - (pad.bays - 1) / 2) * (pad.length / pad.bays);
      const x = pad.x + tx * u;
      const z = pad.z + tz * u;
      const out1 = pad.depth / 2 + 0.9;
      out.push({
        id: `parked:${pad.id}:${i}`,
        pad: pad.id,
        kind: pad.kind,
        x,
        z,
        rotationY: pad.kind === "layby" ? pad.angle : Math.atan2(pad.nx, pad.nz),
        door: { x: x - pad.nx * out1, z: z - pad.nz * out1 },
        // A lay-by bay is a vehicle long; a car-park bay a vehicle deep.
        fits: pad.kind === "layby" ? pad.length / pad.bays : pad.depth,
      });
    }
  }
  return out;
}

/** Which bay each parked vehicle stands in at the start (by id), as a map from bay id to the vehicle. */
export function initialOccupancy(bays: readonly Bay[], parked: readonly ParkedSpec[]): Map<string, ParkedSpec | null> {
  const byId = new Map(parked.map((p) => [p.id, p] as const));
  return new Map(bays.map((b) => [b.id, byId.get(b.id) ?? null] as const));
}

export const fitsBay = (bay: Bay, kind: VehicleKind): boolean => KINDS[kind].length <= bay.fits + 0.5;

/**
 * The free bay a driver passing (x, z) pulls into: within `reach`, big enough, not reserved, nearest first (ties by id).
 */
export function freeBayNear(bays: readonly Bay[], occ: ReadonlyMap<string, ParkedSpec | null>, reserved: ReadonlySet<string>, x: number, z: number, reach: number, kind: VehicleKind): Bay | null {
  let best: Bay | null = null;
  let bd = reach;
  for (const b of bays) {
    if (occ.get(b.id) || reserved.has(b.id) || !fitsBay(b, kind)) continue;
    const d = Math.hypot(b.x - x, b.z - z);
    if (d < bd || (d === bd && best && b.id < best.id)) {
      bd = d;
      best = b;
    }
  }
  return best;
}

/**
 * The parked vehicle a townsperson sets off to borrow at a tick: one in a bay between `near` and `far` of the player (so it happens
 * where it can be seen, but not under their feet), not reserved or taken, chosen by a hash of the tick among those, nearest first.
 */
export function pickBorrow(bays: readonly Bay[], occ: ReadonlyMap<string, ParkedSpec | null>, reserved: ReadonlySet<string>, player: Pt, tick: number, near = 25, far = 140): Bay | null {
  const cands = bays
    .filter((b) => occ.get(b.id) && !reserved.has(b.id))
    .map((b) => ({ b, d: Math.hypot(b.x - player.x, b.z - player.z) }))
    .filter((c) => c.d >= near && c.d <= far)
    .sort((p, q) => p.d - q.d || (p.b.id < q.b.id ? -1 : 1));
  if (cands.length === 0) return null;
  // Nearer ones are likelier (the index is a squared uniform draw): a borrow is a thing to watch, not a rumour from across town.
  const u = (hash32(`borrow:${tick}`) % 1000) / 1000;
  return cands[Math.floor(u * u * cands.length)].b;
}

/** The nearest occupied, unreserved bay within `reach` of a point (where a driver left on foot goes to find another ride). */
export function takenBayNear(bays: readonly Bay[], occ: ReadonlyMap<string, ParkedSpec | null>, reserved: ReadonlySet<string>, x: number, z: number, reach: number): Bay | null {
  let best: Bay | null = null;
  let bd = reach;
  for (const b of bays) {
    if (!occ.get(b.id) || reserved.has(b.id)) continue;
    const d = Math.hypot(b.x - x, b.z - z);
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return best;
}

/**
 * Where a vehicle leaving a bay joins the traffic: the nearest point of any route, driving the way that keeps the bay on its right
 * (vehicles keep right, so it pulls straight out into its own lane). Only streets the vehicle fits; null when none is near.
 */
export function routeEntry(world: VehicleWorld, at: Pt, kind: VehicleKind, reach = 30): { route: number; s: number; dir: 1 | -1; x: number; z: number; heading: number } | null {
  let best: { route: number; s: number; d: number } | null = null;
  world.routes.forEach((route, ri) => {
    // Only a street whose lane the vehicle fits (as the traffic itself keeps to), and not a stub too short to drive.
    if (!fitsRoute(kind, route) || route.length < 8) return;
    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1];
      const b = route.points[i];
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const len2 = ex * ex + ez * ez || 1;
      const t = Math.min(1, Math.max(0, ((at.x - a.x) * ex + (at.z - a.z) * ez) / len2));
      const d = Math.hypot(at.x - (a.x + ex * t), at.z - (a.z + ez * t));
      if (d < reach && (!best || d < best.d)) best = { route: ri, s: route.cum[i - 1] + (route.cum[i] - route.cum[i - 1]) * t, d };
    }
  });
  if (!best) return null;
  const { route: ri, s } = best as { route: number; s: number; d: number };
  const route = world.routes[ri];
  // Keep 2 units off the very end, so a vehicle never starts on a turn-round.
  const sc = Math.min(route.length - 2, Math.max(2, s));
  const p = pointAt(route, sc);
  // Right of travel for forward (fx, fz) is (-fz, fx); with dir = +1 forward is (tx, tz).
  const rightOfPlus = (at.x - p.x) * -p.tz + (at.z - p.z) * p.tx;
  const dir: 1 | -1 = rightOfPlus >= 0 ? 1 : -1;
  return { route: ri, s: sc, dir, x: p.x, z: p.z, heading: Math.atan2(p.tx * dir, p.tz * dir) };
}
