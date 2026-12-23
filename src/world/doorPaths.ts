import type { LayoutModel, LotLayout, RoadSegment } from "@/types";
import { streetIndex } from "@/lib/vehicles/streetIndex";
import { doorWorld } from "./walk/buildingKit";
import { buildingFootprints } from "./walk/footprints";
import { indexFootprints, pushOut } from "./stream/collision";
import { distToStreet, townStreets } from "./streetNetwork";

/**
 * Garden paths (D-103): a paved stone walk from every house's front door to the footpath of a street, so each house reads as reached
 * from the street and not dropped on the grass. Pure and deterministic: it depends only on the lots, the streets and the kit's doors.
 *
 * The walk leaves the door straight ahead, the way the house faces. Where that meets a street (court houses face their lane, D-102)
 * that is the whole path. Where it does not (a house in a treemap block whose door faces a neighbour), the walk goes out through the
 * front of its own plot (where a plot fence leaves its gate) and then turns for the nearest street it can reach without crossing a
 * house: directly, or round the side of its own plot.
 */

export interface DoorPath {
  fileId: string;
  /** From the door to the edge of a street (just inside its footpath, so the street's paving covers the join). */
  points: Array<{ x: number; z: number }>;
  width: number;
}

/** Paving width: wide enough to read as a path from the street, narrow beside a 6.5 m lane. */
export const DOOR_PATH_WIDTH = 1.8;
/** How far a walk may go straight out from the door before it is a dogleg instead. */
const STRAIGHT_REACH = 40;
/** How far from the plot's front the nearest street may be. */
const TURN_REACH = 50;
/** A straight walk up to this long is taken without looking for a dogleg. */
const SHORT_WALK = 9;
/** A dogleg replaces a longer straight walk when it is under this share of its length. */
const DOGLEG_GAIN = 0.6;
/** Doglegs tried per house, nearest first. */
const MAX_TRIES = 8;
/** Sample step when checking a walk is clear of houses. */
const STEP = 0.75;
/** The walk tucks this far under the street's footpath, so there is no seam. */
const TUCK = 0.4;
/** Margin past the plot's front edge before a dogleg turns (clear of the fence line). */
const FRONT_CLEAR = 1.1;

type P = { x: number; z: number };

/** Every house's walk, in lot order. A house with no walk that stays clear of other houses gets none. */
export function planDoorPaths(lots: readonly LotLayout[], streets: readonly Pick<RoadSegment, "points" | "width" | "kind">[], hallId?: string): DoorPath[] {
  const roads = streets.filter((s) => s.kind !== "bridge");
  if (roads.length === 0) return [];
  const near = streetIndex(roads);
  const houses = buildingFootprints(lots, hallId);
  const world = indexFootprints(houses);
  const r = DOOR_PATH_WIDTH / 2;
  const out: DoorPath[] = [];

  /** Is p on a street's paving (footpath included)? */
  const onStreet = (p: P): boolean => near(p.x, p.z, 1).some((s) => distToStreet(s, p.x, p.z) < s.width / 2);

  lots.forEach((lot, i) => {
    const own = houses[i];
    const dir = { x: Math.sin(lot.rotationY), z: Math.cos(lot.rotationY) };
    const door = doorWorld(lot, lot.fileId === hallId) ?? { x: lot.x + dir.x * own.hd, z: lot.z + dir.z * own.hd };
    // Clear of other houses; its own is behind the walk out of the door (whose socket sits a little inside the model's box), and after the turn the walk keeps off its whole plot.
    const clear = (p: P, skipOwn: boolean, ownLot: boolean): boolean => {
      for (const f of world.near(p.x, p.z, r)) {
        if (f === own && skipOwn) continue;
        if (pushOut(f, p.x, p.z, r)) return false;
      }
      return !(ownLot && inLot(lot, p, r));
    };

    // 1. Straight out of the door.
    const straight = (() => {
      for (let t = 0; t <= STRAIGHT_REACH; t += STEP) {
        const p = { x: door.x + dir.x * t, z: door.z + dir.z * t };
        if (onStreet(p)) return [door, { x: p.x + dir.x * TUCK, z: p.z + dir.z * TUCK }];
        if (!clear(p, true, false)) return null;
      }
      return null;
    })();
    const straightLen = straight ? Math.hypot(straight[1].x - door.x, straight[1].z - door.z) : Infinity;
    // A short straight walk is always the walk; a long one gives way to a much shorter dogleg (a door facing a deep garden, with a lane
    // just round the side), since nobody walks thirty metres to a far street with a near one at hand.
    const dog = straightLen > SHORT_WALK ? dogleg() : null;
    const best = dog && dog.len < straightLen * DOGLEG_GAIN ? dog.pts : straight ?? dog?.pts;
    if (best) out.push({ fileId: lot.fileId, points: best, width: DOOR_PATH_WIDTH });

    /** Out through the front of the plot, then for a street: the shortest such walk that keeps clear, or null. */
    function dogleg(): { pts: P[]; len: number } | null {
      // 2. Out through the front of the plot, then for a street.
      const ahead = (lot.x - door.x) * -dir.x + (lot.z - door.z) * -dir.z; // door's distance in front of the lot's centre
      const stub = Math.max(1.5, lot.length / 2 - ahead + FRONT_CLEAR);
      const front = { x: door.x + dir.x * stub, z: door.z + dir.z * stub };
      for (let t = 0; t <= stub; t += STEP) if (!clear({ x: door.x + dir.x * t, z: door.z + dir.z * t }, true, false)) return null;
      const side = { x: dir.z, z: -dir.x };
      // Lateral offset of the door from the lot's centre line, to reach just past either side of the plot.
      const lat = (door.x - lot.x) * side.x + (door.z - lot.z) * side.z;
      const starts: P[][] = [[door, front]];
      for (const sgn of [1, -1]) {
        const reach = lot.width / 2 - sgn * lat + FRONT_CLEAR;
        starts.push([door, front, { x: front.x + side.x * sgn * reach, z: front.z + side.z * sgn * reach }]);
      }
      // Every (lead, street) pair, shortest first by how far it has to go; the first that lands clear is the walk.
      const tries: Array<{ lead: P[]; q: P; width: number; est: number }> = [];
      for (const lead of starts) {
        const from = lead[lead.length - 1];
        let leadLen = 0;
        for (let k = 1; k < lead.length; k++) leadLen += Math.hypot(lead[k].x - lead[k - 1].x, lead[k].z - lead[k - 1].z);
        for (const s of near(from.x, from.z, TURN_REACH)) {
          const q = nearestOn(s, from);
          const d = Math.hypot(q.x - from.x, q.z - from.z);
          if (d <= TURN_REACH) tries.push({ lead, q, width: s.width, est: leadLen + d - s.width / 2 });
        }
      }
      tries.sort((a, b) => a.est - b.est);
      const sideOk = new Map<P[], boolean>();
      // The nearest few are enough: past them a walk is long anyway, and a big town has thousands of houses to try.
      for (const t of tries.slice(0, MAX_TRIES)) {
        const from = t.lead[t.lead.length - 1];
        if (t.lead.length === 3) {
          if (!sideOk.has(t.lead)) sideOk.set(t.lead, legClear(t.lead[1], from, (p) => clear(p, false, false)));
          if (!sideOk.get(t.lead)) continue;
        }
        const to = landOn(from, t.q, t.width, onStreet);
        if (!to || !legClear(from, to, (p) => clear(p, false, true))) continue;
        const pts = [...t.lead, to];
        let len = 0;
        for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z);
        return { pts, len };
      }
      return null;
    }
  });
  return out;
}

/** The walks of a town, once per set of lots (the walk scene, its props and both maps share them). */
const cache = new WeakMap<readonly LotLayout[], DoorPath[]>();
export function townDoorPaths(layout: Pick<LayoutModel, "roads" | "lots"> & Partial<Pick<LayoutModel, "landmarks" | "bounds">>): DoorPath[] {
  // Only a whole layout is cached: a partial one (no bounds, so no ring road) must not hand its walks to the scene.
  const hit = layout.bounds ? cache.get(layout.lots) : undefined;
  if (hit) return hit;
  const hallId = layout.landmarks?.find((l) => l.kind === "town_hall")?.refId;
  const paths = planDoorPaths(layout.lots, townStreets(layout), hallId);
  if (layout.bounds) cache.set(layout.lots, paths);
  return paths;
}

const keepCache = new WeakMap<readonly DoorPath[], (x: number, z: number, r: number) => boolean>();
/** `doorPathKeepOut` of a town's walks, shared by every planner that keeps off them. */
export function onDoorPath(layout: Pick<LayoutModel, "roads" | "lots"> & Partial<Pick<LayoutModel, "landmarks" | "bounds">>): (x: number, z: number, r: number) => boolean {
  const paths = townDoorPaths(layout);
  return keepCache.get(paths) ?? keepCache.set(paths, doorPathKeepOut(paths)).get(paths)!;
}

/**
 * A keep-out for scenery: true where a disc of radius r would stand on a walk (with a little air), so lamps, benches, shrubs and
 * fences leave the walks open.
 */
export function doorPathKeepOut(paths: readonly DoorPath[]): (x: number, z: number, r: number) => boolean {
  const segs = paths.flatMap((p) => p.points.slice(1).map((b, k) => ({ a: p.points[k], b, w: p.width })));
  const idx = streetIndex(segs.map((s) => ({ points: [s.a, s.b], width: s.w })));
  return (x, z, r) => idx.indices(x, z, r + 1).some((k) => segDist(x, z, segs[k].a, segs[k].b) < segs[k].w / 2 + r + 0.3);
}

/** Every point along a, b (both ends included) passes `ok`. */
function legClear(a: P, b: P, ok: (p: P) => boolean): boolean {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(1, Math.ceil(len / STEP));
  for (let k = 0; k <= n; k++) if (!ok({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n })) return false;
  return true;
}

/**
 * Where the leg from `from` towards the street point `q` first reaches any street's paving, carried TUCK further on; null when `from` is
 * already on one (no leg needed would mean the lead itself ended on a street, which the straight walk would have found).
 */
function landOn(from: P, q: P, width: number, onStreet: (p: P) => boolean): P | null {
  const len = Math.hypot(q.x - from.x, q.z - from.z);
  if (len < 1e-6) return null;
  const ux = (q.x - from.x) / len;
  const uz = (q.z - from.z) / len;
  const stop = len - width / 2 + TUCK;
  for (let t = 0; t <= len; t += STEP / 2) {
    if (onStreet({ x: from.x + ux * t, z: from.z + uz * t })) return t < STEP ? null : { x: from.x + ux * (t + TUCK), z: from.z + uz * (t + TUCK) };
  }
  return { x: from.x + ux * stop, z: from.z + uz * stop };
}

function nearestOn(s: Pick<RoadSegment, "points">, p: P): P {
  let best = { x: s.points[0].x, z: s.points[0].z };
  let bd = Infinity;
  for (let k = 1; k < s.points.length; k++) {
    const a = s.points[k - 1];
    const b = s.points[k];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * ex + (p.z - a.z) * ez) / (ex * ex + ez * ez || 1)));
    const q = { x: a.x + ex * t, z: a.z + ez * t };
    const d = Math.hypot(p.x - q.x, p.z - q.z);
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  return best;
}

function inLot(lot: LotLayout, p: P, r: number): boolean {
  const dx = p.x - lot.x;
  const dz = p.z - lot.z;
  const c = Math.cos(lot.rotationY);
  const s = Math.sin(lot.rotationY);
  return Math.abs(dx * c - dz * s) < lot.width / 2 + r - 0.05 && Math.abs(dx * s + dz * c) < lot.length / 2 + r - 0.05;
}

function segDist(px: number, pz: number, a: P, b: P): number {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.min(1, Math.max(0, ((px - a.x) * ex + (pz - a.z) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(px - (a.x + ex * t), pz - (a.z + ez * t));
}

