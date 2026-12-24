import { hash32, mulberry32 } from "@/lib/layout";
import { townStreets } from "./streetNetwork";
import { planMarket, planMarkets } from "./marketPlan";
import { planStrolls, type SeatSpot } from "./strolls";
import type { LayoutModel } from "@/types";
import { plazaRadius } from "./decor";
import { goodsOf, type Goods } from "./goods";
import { inSquareField } from "./plazaShape";
import { buildRoadGraph, nearestOnGraph, shortestRoute, walkGraph, type RoadGraph } from "./roadGraph";
import { planJunctions, ZEBRA_DEPTH, ZEBRA_REACH } from "./junctionPlan";
import { roadProfile } from "@/lib/vehicles/profile";
import { SIGNAL_AMBER, SIGNAL_CYCLE, SIGNAL_GREEN } from "@/lib/vehicles/signals";

/*
 * The town's small motions. Everything is a pure function of (plan, time), so animals, smoke and clouds
 * are deterministic: the same repo shows the same creatures on the same streets, and a test can sample
 * any moment. No per-frame state is kept, which also keeps the per-frame cost tiny.
 */

type Point = { x: number; z: number };

export interface Animal {
  id: string;
  path: Point[];
  /** Cumulative length at each path point. */
  cumulative: number[];
  length: number;
  speed: number;
  /** Where on the path (in units of length) it starts. */
  offset: number;
  /** Sideways shift, so animals sharing a street do not walk through each other. */
  lane: number;
  /** Sideways offset at each path point (a walker on a long route crosses streets of different widths); `lane` when absent. */
  lanes?: number[];
  scale: number;
  color: string;
  /** Which GLB creature stands for it in walk mode. */
  species: "sheep" | "cow" | "dog" | "cat" | "chicken" | "villager-a" | "villager-b" | "villager-c" | "villager-d";
  /** Shirt, hat and trousers tints for townspeople (animals use `color` for everything). */
  outfit?: [string, string, string];
  /**
   * Zebra crossings of signalled junctions on a townsperson's route (D-092): the stretch of path [s0, s1] on the stripes, and the light
   * of the street it crosses. They wait at the kerb until that street's traffic has red, with time enough to get across.
   */
  crossings?: Array<{ s0: number; s1: number; group: 0 | 1; offset: number }>;
  /** Seconds a townsperson on an errand stands at each end of the route (at a door or a stall) before walking back (D-093). */
  dwell?: number;
  /** What the walk is for, when it is a trip with a purpose (D-093): to a file it imports, to a neighbour in its folder, or shopping. */
  purpose?: TripPurpose;
  /** A stroller in a square (D-117): the bench seat at the start and at the end of the route, where they sit out the dwell, or null. */
  seats?: [SeatSpot | null, SeatSpot | null];
  /** What happens at the start and at the end of the route (D-121): a purchase at a shop's counter, or going indoors at home. */
  ends?: [RouteEnd | null, RouteEnd | null];
}

/**
 * One end of a walker's route (D-121). A customer at a counter faces the shop, stays `dwell` seconds and walks off carrying `buys`; a
 * walker back at their own door goes `indoors` (not drawn) for the dwell, and comes out again later.
 */
export interface RouteEnd {
  /** Seconds spent there, in place of the walker's `dwell`. */
  dwell?: number;
  /** Heading while there (facing the counter). */
  face?: number;
  /** What they buy there, carried until they reach the other end. */
  buys?: Goods;
  /** Inside the house while there: not drawn. */
  indoors?: boolean;
}

export type TripPurpose = "import" | "neighbour" | "shopping";

/** A trip with a purpose (D-093): from one door to another place, both in world units. Planned from the repo by `planTrips`. */
export interface Trip {
  id: string;
  purpose: TripPurpose;
  from: Point;
  to: Point;
  /** A shopping trip (D-121): what is bought at the far end, and the way the customer faces the counter. */
  goods?: Goods;
  face?: number;
}

export interface AnimalPose {
  x: number;
  z: number;
  heading: number;
  /** False while a townsperson stands waiting at a crossing (no steps). */
  moving?: boolean;
}

const COATS = [
  { color: "#ffffff", scale: 2.1, species: "sheep" }, // sheep
  { color: "#8a6a4a", scale: 1.6, species: "dog" }, // dog
  { color: "#d9b38c", scale: 1.9, species: "sheep" }, // goat (a tan sheep in walk mode)
  { color: "#3a3a3a", scale: 1.3, species: "cat" }, // cat
  { color: "#f4efe4", scale: 1.1, species: "chicken" }, // hen
] as const;

function measure(path: Point[]): { cumulative: number[]; length: number } {
  const cumulative = [0];
  for (let i = 1; i < path.length; i++) cumulative.push(cumulative[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
  return { cumulative, length: cumulative[cumulative.length - 1] };
}

/** A ring around the square: animals always have somewhere to walk, even in a town with no streets. */
type Walkable = Pick<LayoutModel, "roads" | "landmarks"> & Partial<Pick<LayoutModel, "lots" | "bounds" | "decor">>;

/** Clearance (world units) an animal keeps from walls and props; the walk-mode chibi animals are about 2.4 across. */
const ROAM_MARGIN = 2.5;
const CELL = 16;

/** Obstacles for free roaming: house footprints (rotated rectangles) and decor/landmark discs, bucketed in a grid so a test costs a handful of comparisons. */
export function obstacleIndex(layout: Walkable, margin = ROAM_MARGIN, withRoads = false) {
  type Box = { x: number; z: number; hw: number; hl: number; c: number; s: number } | { x: number; z: number; r: number };
  const grid = new Map<string, Box[]>();
  const put = (b: Box, reach: number) => {
    for (let i = Math.floor((b.x - reach) / CELL); i <= Math.floor((b.x + reach) / CELL); i++)
      for (let j = Math.floor((b.z - reach) / CELL); j <= Math.floor((b.z + reach) / CELL); j++) {
        const k = `${i},${j}`;
        (grid.get(k) ?? grid.set(k, []).get(k)!).push(b);
      }
  };
  for (const l of layout.lots ?? []) {
    const hw = l.width / 2 + margin;
    const hl = l.length / 2 + margin;
    put({ x: l.x, z: l.z, hw, hl, c: Math.cos(l.rotationY), s: Math.sin(l.rotationY) }, Math.hypot(hw, hl));
  }
  for (const d of layout.decor ?? []) put({ x: d.x, z: d.z, r: 1.2 * d.scale + margin * 0.6 }, 1.2 * d.scale + margin);
  // The square and the greens are open ground (their own planners dress them), not something to keep clear of.
  for (const m of layout.landmarks) if (m.kind !== "square" && m.kind !== "green") put({ x: m.x, z: m.z, r: 5 }, 5);
  if (withRoads) {
    // Roads become a string of discs, one every 3 units, so a point near any street counts as blocked.
    for (const r of townStreets(layout))
      for (let i = 1; i < r.points.length; i++) {
        const a = r.points[i - 1];
        const b = r.points[i];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        const rad = r.width / 2 + margin;
        for (let k = 0; k <= Math.ceil(len / 3); k++) {
          const t = len === 0 ? 0 : Math.min(1, (k * 3) / len);
          put({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, r: rad }, rad);
        }
      }
  }
  return (x: number, z: number): boolean => {
    for (const b of grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
      const dx = x - b.x;
      const dz = z - b.z;
      if ("r" in b) {
        if (dx * dx + dz * dz < b.r * b.r) return true;
      } else {
        // Into the lot's own frame (rotationY turns the lot about the vertical axis).
        const lx = dx * b.c - dz * b.s;
        const lz = dx * b.s + dz * b.c;
        if (Math.abs(lx) < b.hw && Math.abs(lz) < b.hl) return true;
      }
    }
    return false;
  };
}

/** A wandering route over open ground: a chain of short legs that never cross a house or prop, so a creature can cross lawns, squares and yards. */
function roamPath(rng: () => number, blocked: (x: number, z: number) => boolean, halfW: number, halfD: number, near: Point | null): Point[] | null {
  const inside = (x: number, z: number) => Math.abs(x) < halfW && Math.abs(z) < halfD && !blocked(x, z);
  let start: Point | null = null;
  for (let t = 0; t < 40 && !start; t++) {
    // Mostly near the person-scale heart of the town, so roamers are met rather than lost on the far edge.
    const c = near && rng() < 0.7 ? { x: near.x + (rng() - 0.5) * 260, z: near.z + (rng() - 0.5) * 260 } : { x: (rng() - 0.5) * 2 * halfW, z: (rng() - 0.5) * 2 * halfD };
    if (inside(c.x, c.z)) start = c;
  }
  if (!start) return null;
  const pts: Point[] = [start];
  for (let leg = 0; leg < 6; leg++) {
    const from = pts[pts.length - 1];
    for (let t = 0; t < 14; t++) {
      const a = rng() * Math.PI * 2;
      const d = 8 + rng() * 14;
      const to = { x: from.x + Math.cos(a) * d, z: from.z + Math.sin(a) * d };
      let clear = inside(to.x, to.z);
      for (let k = 1; clear && k < Math.ceil(d / 1.5); k++) clear = inside(from.x + ((to.x - from.x) * k * 1.5) / d, from.z + ((to.z - from.z) * k * 1.5) / d);
      if (clear) {
        pts.push(to);
        break;
      }
    }
  }
  return pts.length >= 2 ? pts : null;
}

/** The promenade round the fountain, inside the ring of stalls (stalls sit at 0.76 of the radius, the fountain fills under 0.25). */
function plazaRing(layout: Walkable): Point[] {
  const square = layout.landmarks.find((l) => l.kind === "square");
  if (!square) return [];
  // The market's aisle, between the counters and the seating round the fountain (a full layout has a market plan).
  const full = layout as Partial<LayoutModel>;
  const market = full.districts && full.roads && full.bounds && full.lots ? planMarket(layout as LayoutModel) : null;
  // The aisle loop in front of the counters, following the square's own shape (D-108).
  if (market && market.stalls.length) return [...market.aisle, market.aisle[0]];
  const r = Math.max(2.5, plazaRadius({ lots: layout.lots ?? [], landmarks: layout.landmarks }) * 0.46);
  return Array.from({ length: 17 }, (_, i) => ({ x: square.x + Math.cos((i / 16) * Math.PI * 2) * r, z: square.z + Math.sin((i / 16) * Math.PI * 2) * r }));
}

/** The strolling loop of every square with stalls (D-111): the market square's first, then the neighbourhood squares'. */
function plazaRings(layout: Walkable): Point[][] {
  const main = plazaRing(layout);
  const full = layout as Partial<LayoutModel>;
  if (!main.length || !(full.districts && full.roads && full.bounds && full.lots)) return main.length ? [main] : [];
  const more = planMarkets(layout as LayoutModel)
    .slice(1)
    .filter((m) => m.stalls.length && m.aisle.length > 2)
    .map((m) => [...m.aisle, m.aisle[0]]);
  return [main, ...more];
}

/** Creatures walking the town's streets (and the square), at most `count`. Streets are the layout's own road segments. */
export function planAnimals(layout: Walkable, count: number, opts: { roam?: boolean; fenced?: readonly Meadow[] } = {}): Animal[] {
  if (count <= 0) return [];
  // Free roaming needs the town's extent; without it (or in a bare test layout) animals keep to the streets.
  const sq0 = layout.landmarks.find((l) => l.kind === "square");
  const base = opts.roam && layout.bounds ? obstacleIndex(layout) : null;
  // Animals keep out of the market square (it is for people): its whole field (D-108).
  const lots = layout.lots ?? [];
  // Nor do they wander through a paddock's rails (D-117): the paddock and the dressing round it are kept clear.
  const fenced = opts.fenced ?? [];
  const blocked = base ? (x: number, z: number) => base(x, z) || (!!sq0 && inSquareField({ lots, landmarks: layout.landmarks }, x, z, 2)) || inPaddock(fenced, x, z, 2.5) : null;
  const roam = blocked && layout.bounds ? { blocked, halfW: layout.bounds.width / 2 - 6, halfD: layout.bounds.depth / 2 - 6 } : null;
  const square = layout.landmarks.find((l) => l.kind === "square") ?? null;
  const paths: Point[][] = layout.roads.map((r) => r.points).filter((pts) => pts.length >= 2 && measure(pts).length >= 8);
  // A town with no streets: they stroll round the square instead (otherwise the square is left to the townspeople).
  if (paths.length === 0) {
    const ring = plazaRing(layout);
    if (ring.length) paths.push(ring);
  }
  if (paths.length === 0) return [];
  const out: Animal[] = [];
  for (let i = 0; i < count; i++) {
    const id = `animal:${i}`;
    const rng = mulberry32(hash32(id));
    const coatPick = COATS[Math.floor(rng() * COATS.length)];
    // Four in five wander freely over lawns and squares; the rest keep to the streets so the roads are never empty.
    const wild = roam && i % 5 !== 0 ? roamPath(rng, roam.blocked, roam.halfW, roam.halfD, square) : null;
    if (wild) {
      const { cumulative, length } = measure(wild);
      out.push({ id, path: wild, cumulative, length, speed: 0.8 + rng() * 1.2, offset: rng() * length, lane: 0, scale: coatPick.scale, color: coatPick.color, species: coatPick.species });
      continue;
    }
    // Street walkers spread across the streets (the market square is left to the townspeople).
    const path = paths[Math.floor(rng() * paths.length)];
    const coat = coatPick;
    const { cumulative, length } = measure(path);
    out.push({ id, path, cumulative, length, speed: 0.8 + rng() * 1.2, offset: rng() * length, lane: (rng() - 0.5) * 2, scale: coat.scale, color: coat.color, species: coat.species });
  }
  return out;
}

const SHIRTS = ["#E0402C", "#2F78E0", "#FF9A1F", "#9A4FBF", "#1FB5A8", "#F2D14A", "#E87AA6", "#5FB04A"] as const;
const HATS = ["#8A4B2A", "#3B5BA8", "#C9553B", "#5C3B7A", "#2F7D5B", "#D9B36A"] as const;
const TROUSERS = ["#4A5A7A", "#6B4A33", "#3C3C46", "#7A6A4A", "#46603C"] as const;
const FOLK = ["villager-a", "villager-b", "villager-c", "villager-d"] as const;

/**
 * How many townspeople the town holds: about one for every four files, never fewer than a handful in a town with houses,
 * and capped by the quality tier. A bigger repo is a busier town.
 */
export function populationFor(lots: number, cap: number): number {
  if (lots <= 0 || cap <= 0) return 0;
  return Math.min(cap, Math.max(Math.min(5, cap), Math.round(lots / 4)));
}

/** Most townspeople a town plans, however big (planning stays quick); only those near the player are drawn. */
export const RESIDENTS_MAX = 3000;
/** How far around you the town is judged (the herd's drawing range), and how many people you should meet there. */
const SEEN_R = 170;
const SEEN_TARGET = 25;

/**
 * How many townspeople the town has out and about (D-096). People live in houses, so it is so many per house, and how many per house is
 * set by how closely the houses stand: wherever you stand you should see about SEEN_TARGET people, in a 20-file hamlet, a compact
 * 3000-file town or a 5000-file monorepo whose folders spread its houses thin. Between a quarter and 1.2 per house, at least a handful,
 * at most RESIDENTS_MAX. No quality cap here: the tier only limits how many are drawn around the player.
 */
export function residentsFor(lots: ReadonlyArray<{ x: number; z: number }>): number {
  const n = lots.length;
  if (n === 0) return 0;
  // Houses within SEEN_R of a house, on average over up to 200 houses spread through the list (a grid keeps it quick).
  const grid = new Map<string, number>();
  const key = (x: number, z: number) => `${Math.floor(x / SEEN_R)},${Math.floor(z / SEEN_R)}`;
  for (const l of lots) grid.set(key(l.x, l.z), (grid.get(key(l.x, l.z)) ?? 0) + 1);
  const cells = (x: number, z: number) => {
    let c = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) c += grid.get(key(x + i * SEEN_R, z + j * SEEN_R)) ?? 0;
    return c;
  };
  const step = Math.max(1, Math.floor(n / 200));
  let sum = 0;
  let k = 0;
  for (let i = 0; i < n; i += step, k++) sum += cells(lots[i].x, lots[i].z);
  // Nine cells hold about 9 / pi of the houses in a circle of radius SEEN_R.
  const near = Math.max(1, (sum / Math.max(1, k)) * (Math.PI / 9));
  const perHouse = Math.min(1.2, Math.max(0.25, SEEN_TARGET / near));
  // A hamlet still has a few people about, but not more than its houses could hold (two to a house).
  return Math.min(RESIDENTS_MAX, Math.max(Math.min(5, 2 * n), Math.round(n * perHouse)));
}

/** Most people on the square's promenade, so a big town's thousand residents do not all crowd the market. */
const PLAZA_MAX = 14;

/**
 * Townspeople on the pavements, spread evenly over the whole street network: villager i starts at the i-th of n evenly spaced points along the
 * total street length, then walks a long route that turns at junctions (so they cross the town, not one folder's street), on the footpath.
 * A few gather on the promenade round the square.
 */
export function planVillagers(layout: Walkable, count: number, trips: readonly Trip[] = [], homes: readonly Point[] = [], regulars: readonly Trip[] = []): Animal[] {
  if (count <= 0 && regulars.length === 0) return [];
  // The zebras of the signalled junctions, which townspeople cross on when the lights let them (D-092).
  const zebras =
    layout.bounds && layout.lots
      ? planJunctions({ roads: layout.roads, bounds: layout.bounds, lots: layout.lots, landmarks: layout.landmarks })
          .filter((j) => j.signal)
          .flatMap((j) => j.arms.map((arm) => ({ x: j.x + arm.ux * arm.zebra, z: j.z + arm.uz * arm.zebra, ux: arm.ux, uz: arm.uz, half: ZEBRA_DEPTH / 2 + ZEBRA_REACH, across: roadProfile(arm.width).carriage / 2, group: arm.group, offset: j.offset })))
      : [];
  const graph = buildRoadGraph(townStreets(layout));
  const rings = plazaRings(layout);
  const ring = rings[0] ?? [];
  if (graph.edges.length === 0 && ring.length === 0) return [];
  const out: Animal[] = [];
  // Strolls round each square with stalls (D-117), in the same order as `rings`; a bare test layout keeps to the rings.
  const fullLayout = layout as Partial<LayoutModel>;
  const strollSquares = fullLayout.districts && fullLayout.roads && fullLayout.bounds && fullLayout.lots ? planMarkets(layout as LayoutModel).filter((m, k) => k === 0 || (m.stalls.length && m.aisle.length > 2)) : [];
  const strolls = rings.map((_, k) => (strollSquares[k] && strollSquares[k].stalls.length ? planStrolls(strollSquares[k], PLAZA_MAX * 2, `${fullLayout.repoId ?? ""}:${k}`) : []));
  const strollUsed = rings.map(() => 0);
  // Each neighbourhood square draws its own few strollers on top of the market square's share.
  const onPlaza = ring.length ? (graph.edges.length ? Math.min(PLAZA_MAX * rings.length, Math.floor(count / 8)) : count) : 0;
  const onStreets = Math.max(1, count - onPlaza);
  let plazaUsed = 0;
  let street = 0;
  // About one street walker in three is on an errand instead (D-093): the total stays what `populationFor` gives.
  let trip = 0;
  for (let i = 0; i < count; i++) {
    const id = `villager:${i}`;
    const rng = mulberry32(hash32(id));
    const pick = <T,>(list: readonly T[]) => list[Math.floor(rng() * list.length)];
    const shirt = pick(SHIRTS);
    const look = { scale: 1.1, color: shirt, species: pick(FOLK), outfit: [shirt, pick(HATS), pick(TROUSERS)] as [string, string, string] };
    if (ring.length && plazaUsed < onPlaza && (i % 8 === 0 || graph.edges.length === 0)) {
      // The market square takes every other stroller; the rest go round the neighbourhood squares in turn.
      const which = rings.length > 1 && plazaUsed % 2 === 1 ? 1 + (((plazaUsed - 1) / 2) % (rings.length - 1)) : 0;
      const loop = rings[which];
      plazaUsed++;
      const stroll = strolls[which]?.[strollUsed[which]++];
      if (stroll && stroll.path.length >= 2) {
        // A stroll at an easy pace, pausing at each end: sitting on a bench, or looking at a stall.
        const { cumulative, length } = measure(stroll.path);
        const sq = strollSquares[which];
        // At a counter the stroller buys something (D-121): faces the stall, a few seconds, and walks on carrying it.
        const endOf = (k: number | null): RouteEnd | null => {
          if (k === null || !sq) return null;
          const st = sq.stalls[k];
          return { buys: goodsOf("stall", st.trade, st.awning), face: st.rotationY + Math.PI, dwell: 5 + rng() * 3 };
        };
        const ends: [RouteEnd | null, RouteEnd | null] = [endOf(stroll.stalls[0]), endOf(stroll.stalls[1])];
        out.push({ id, path: stroll.path, cumulative, length, speed: 0.7 + rng() * 0.5, offset: rng() * length * 2, lane: 0, dwell: stroll.dwell, seats: stroll.seats, ...(ends[0] || ends[1] ? { ends } : {}), ...look });
        continue;
      }
      const { cumulative, length } = measure(loop);
      out.push({ id, path: loop, cumulative, length, speed: 0.9 + rng() * 0.9, offset: rng() * length, lane: (rng() - 0.5) * 0.6, ...look });
      continue;
    }
    if (trips.length && graph.edges.length && street % 3 === 1 && trip < trips.length) {
      street++;
      // Trips are candidates: a house with no street near its door (an inner plot) is passed over for the next one.
      let v: Animal | null = null;
      while (!v && trip < trips.length) v = tripWalker(graph, trips[trip++], id, rng, look, layout.lots);
      if (v) {
        if (zebras.length) lazyCrossings(v, zebras);
        out.push(v);
        continue;
      }
      street--;
    }
    let ei = 0;
    let along = 0;
    if (homes.length) {
      // A resident (D-096): sets off from the street in front of their own house, so the streets are busiest where the houses are.
      const home = homes[street++ % homes.length];
      const near = nearestOnGraph(graph, home);
      ei = near?.edge ?? 0;
      along = (near?.t ?? 0) * graph.edges[ei].length;
    } else {
      // The k-th of n evenly spaced points along all the streets, nudged a little so rows do not look ruled.
      const at = (((street++ + 0.5) / onStreets + (rng() - 0.5) * 0.3 / onStreets) % 1) * graph.total;
      let acc = 0;
      while (ei < graph.edges.length - 1 && acc + graph.edges[ei].length < at) acc += graph.edges[ei++].length;
      along = at - acc;
    }
    const e = graph.edges[ei];
    const side = rng() < 0.5 ? 1 : -1;
    const jitter = (rng() - 0.5) * 0.5;
    const fromA = rng() < 0.5;
    const walk = walkGraph(graph, ei, fromA ? e.a : e.b, 220 + rng() * 260, rng);
    const { cumulative, length } = measure(walk.points);
    const v: Animal = {
      id,
      path: walk.points,
      cumulative,
      length,
      speed: 0.9 + rng() * 0.9,
      // Arc length from the node it sets off from (node a or node b of its first edge) to where it starts.
      offset: Math.min(length, Math.max(0, fromA ? along : e.length - along)),
      lane: 0,
      lanes: walk.lanes.map((x) => x * side + jitter),
      ...look,
    };
    if (zebras.length) lazyCrossings(v, zebras);
    out.push(v);
  }
  // Every shop's regular customer (D-121), on top of the town's own walkers: from their door to the counter and home again.
  if (graph.edges.length)
    regulars.forEach((t, k) => {
      const id = `customer:${k}`;
      const rng = mulberry32(hash32(id));
      const pick = <T,>(list: readonly T[]) => list[Math.floor(rng() * list.length)];
      const shirt = pick(SHIRTS);
      const v = tripWalker(graph, t, id, rng, { scale: 1.1, color: shirt, species: pick(FOLK), outfit: [shirt, pick(HATS), pick(TROUSERS)] }, layout.lots);
      if (!v) return;
      if (zebras.length) lazyCrossings(v, zebras);
      out.push(v);
    });
  return out;
}

type Zebra = Parameters<typeof findCrossings>[1][number];

/**
 * A walker's zebra crossings, worked out the first time anything asks (D-096): a big town plans a thousand residents, but only those that
 * come near the player are ever posed, so most never need theirs.
 */
function lazyCrossings(v: Animal, zebras: readonly Zebra[]): void {
  let done = false;
  let value: Animal["crossings"];
  Object.defineProperty(v, "crossings", {
    enumerable: true,
    configurable: true,
    get() {
      if (!done) {
        done = true;
        const found = findCrossings(v, zebras);
        value = found?.length ? found : undefined;
      }
      return value;
    },
    set(x: Animal["crossings"]) {
      done = true;
      value = x;
    },
  });
}

/** Longest errand walked (one way); a farther trip is left out rather than sending someone across the whole map. */
export const TRIP_MAX = 700;

/**
 * A townsperson on an errand: out of the door, onto the footpath of the nearest street, the shortest way along the streets (keeping to the
 * footpath on the door's side), across to the other door or stall, a pause there, and back again.
 */
function tripWalker(graph: RoadGraph, trip: Trip, id: string, rng: () => number, look: Pick<Animal, "scale" | "color" | "species" | "outfit">, lots: Walkable["lots"]): Animal | null {
  const route = shortestRoute(graph, trip.from, trip.to, lots?.length ? legClear(lots) : undefined, TRIP_MAX);
  if (!route || route.length > TRIP_MAX) return null;
  const c = route.points;
  // Which side of the street the walker keeps to: the side its door is on.
  const first = c.length > 1 ? { dx: c[1].x - c[0].x, dz: c[1].z - c[0].z } : { dx: 1, dz: 0 };
  const side = (trip.from.x - c[0].x) * -first.dz + (trip.from.z - c[0].z) * first.dx >= 0 ? 1 : -1;
  const path: Point[] = [trip.from, ...offsetLine(c, route.lanes, side), trip.to];
  const clean = path.filter((p, i) => i === 0 || Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z) > 0.05);
  if (clean.length < 2) return null;
  const { cumulative, length } = measure(clean);
  if (length < 4) return null;
  const walker: Animal = { id, path: clean, cumulative, length, speed: 0.9 + rng() * 0.7, offset: rng() * length * 2, lane: 0, dwell: 3 + rng() * 5, purpose: trip.purpose, ...look };
  // A customer (D-121): out of their door, to the counter, a few seconds buying while facing the shop, then home with it and indoors for
  // a while before the next errand.
  if (trip.goods) walker.ends = [{ indoors: true, dwell: 20 + rng() * 40 }, { buys: trip.goods, face: trip.face, dwell: 5 + rng() * 3 }];
  return walker;
}

/**
 * Someone walking one way, starting at time `t0` (D-105): a driver who lost their vehicle heading off along the footpath, or a
 * townsperson walking from their door to a parked vehicle and back home after parking it. Routed like an errand (out to the nearest
 * street's footpath, along the streets keeping to it, across to the end), but walked once: `walkDone` says when they are there.
 * No zebra waits (unpaced), so the pose is a plain function of time. Null when no route is found.
 */
export function oneWayWalker(graph: RoadGraph, from: Point, to: Point, id: string, look: Pick<Animal, "scale" | "color" | "species" | "outfit">, lots: Walkable["lots"], t0: number, speed = 2.4): Animal | null {
  const a = tripWalker(graph, { id, purpose: "neighbour", from, to }, id, () => 0.5, look, lots);
  if (!a) return null;
  // A brisk pace (an errand's 0.9 to 1.6 units a second is a stroll): someone off to fetch a cart. Position = offset + t x speed is s = 0 at t0.
  return { ...a, dwell: undefined, purpose: undefined, crossings: undefined, ends: undefined, speed, offset: -t0 * speed };
}

/** Whether a one-way walker has reached the end of their walk by time t. */
export const walkDone = (a: Animal, t: number): boolean => a.offset + t * a.speed >= a.length;

/**
 * Whether the straight walk from a door to a street point is short and keeps out of every house's lot but the one it starts in (the
 * walker's own front yard). A lot counts as a little smaller than its plot, as fences and hedges stand on the edge.
 */
const LEG_MAX = 36;

const legChecks = new WeakMap<object, (p: Point, q: Point) => boolean>();

export function legClear(lots: NonNullable<Walkable["lots"]>) {
  const hit = legChecks.get(lots);
  if (hit) return hit;
  // Lots bucketed by the cells their extent covers, so a leg is tested against the few houses beside it.
  const CELL_L = 32;
  const grid = new Map<string, Array<(typeof lots)[number]>>();
  for (const l of lots) {
    const r = Math.hypot(l.width, l.length) / 2;
    for (let i = Math.floor((l.x - r) / CELL_L); i <= Math.floor((l.x + r) / CELL_L); i++)
      for (let j = Math.floor((l.z - r) / CELL_L); j <= Math.floor((l.z + r) / CELL_L); j++) (grid.get(`${i},${j}`) ?? grid.set(`${i},${j}`, []).get(`${i},${j}`)!).push(l);
  }
  const around = (p: Point, r: number) => {
    const out = new Set<(typeof lots)[number]>();
    for (let i = Math.floor((p.x - r) / CELL_L); i <= Math.floor((p.x + r) / CELL_L); i++)
      for (let j = Math.floor((p.z - r) / CELL_L); j <= Math.floor((p.z + r) / CELL_L); j++) for (const l of grid.get(`${i},${j}`) ?? []) out.add(l);
    return [...out];
  };
  const inside = (l: (typeof lots)[number], x: number, z: number, pad: number) => {
    const dx = x - l.x;
    const dz = z - l.z;
    const c = Math.cos(l.rotationY);
    const s = Math.sin(l.rotationY);
    return Math.abs(dx * c - dz * s) < l.width / 2 - pad && Math.abs(dx * s + dz * c) < l.length / 2 - pad;
  };
  const check = (p: Point, q: Point): boolean => {
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    if (len > LEG_MAX) return false;
    const near = around(p, len + 1).filter((l) => Math.hypot(l.x - p.x, l.z - p.z) < len + 1 + Math.hypot(l.width, l.length) / 2 && !inside(l, p.x, p.z, -0.5));
    for (let k = 0; k <= Math.ceil(len / 0.5); k++) {
      const t = len === 0 ? 0 : Math.min(1, (k * 0.5) / len);
      const x = p.x + (q.x - p.x) * t;
      const z = p.z + (q.z - p.z) * t;
      if (near.some((l) => inside(l, x, z, 0.3))) return false;
    }
    return true;
  };
  legChecks.set(lots, check);
  return check;
}

/** A centreline moved sideways by each stretch's lane (to the right of travel for side 1), corners mitred so the footpath turns cleanly. */
function offsetLine(c: readonly Point[], lanes: readonly number[], side: 1 | -1): Point[] {
  if (c.length < 2) return c.map((p) => ({ ...p }));
  const seg = (i: number) => {
    const dx = c[i + 1].x - c[i].x;
    const dz = c[i + 1].z - c[i].z;
    const l = Math.hypot(dx, dz) || 1;
    return { ux: dx / l, uz: dz / l, lane: (lanes[i + 1] ?? 0) * side };
  };
  // pathAt's sideways shift is (-dz, dx) x lane.
  const shift = (p: Point, s: { ux: number; uz: number; lane: number }) => ({ x: p.x - s.uz * s.lane, z: p.z + s.ux * s.lane });
  const out: Point[] = [shift(c[0], seg(0))];
  for (let i = 1; i < c.length - 1; i++) {
    const a = seg(i - 1);
    const b = seg(i);
    const pa = shift(c[i], a);
    const pb = shift(c[i], b);
    const cross = a.ux * b.uz - a.uz * b.ux;
    if (Math.abs(cross) < 0.05) {
      out.push({ x: (pa.x + pb.x) / 2, z: (pa.z + pb.z) / 2 });
      continue;
    }
    // Where the two offset lines meet; a hairpin's far-off meeting point falls back to both shifted points.
    const t = ((pb.x - pa.x) * b.uz - (pb.z - pa.z) * b.ux) / cross;
    const m = { x: pa.x + a.ux * t, z: pa.z + a.uz * t };
    if (Math.hypot(m.x - c[i].x, m.z - c[i].z) > 3 * Math.max(Math.abs(a.lane), Math.abs(b.lane), 0.5)) out.push(pa, pb);
    else out.push(m);
  }
  out.push(shift(c[c.length - 1], seg(c.length - 2)));
  return out;
}

/** Position and walking direction at arc length s of a path, with its sideways lane. */
function pathAt(a: Animal, s: number): { x: number; z: number; dx: number; dz: number } {
  let i = 1;
  while (i < a.cumulative.length - 1 && a.cumulative[i] < s) i++;
  const p0 = a.path[i - 1];
  const p1 = a.path[i];
  const segLen = Math.max(1e-6, a.cumulative[i] - a.cumulative[i - 1]);
  const t = Math.min(1, Math.max(0, (s - a.cumulative[i - 1]) / segLen));
  const dx = (p1.x - p0.x) / segLen;
  const dz = (p1.z - p0.z) / segLen;
  const lane = a.lanes ? a.lanes[i - 1] + (a.lanes[i] - a.lanes[i - 1]) * t : a.lane;
  return { x: p0.x + (p1.x - p0.x) * t - dz * lane, z: p0.z + (p1.z - p0.z) * t + dx * lane, dx, dz };
}

function poseAtDistance(a: Animal, travelledTotal: number, moving: boolean): AnimalPose {
  const span = a.length * 2;
  const travelled = ((travelledTotal % span) + span) % span;
  const forward = travelled <= a.length;
  const s = forward ? travelled : span - travelled;
  const p = pathAt(a, s);
  const dir = forward ? 1 : -1;
  return { x: p.x, z: p.z, heading: Math.atan2(p.dx * dir, p.dz * dir), moving };
}

/**
 * Walks the path back and forth: position is a triangle wave of time, and the heading flips at each end. A townsperson with crossings
 * on the route also waits at each zebra for the lights, so their position is the walk advanced from the start of time, event by event;
 * a cursor per walker keeps that cheap frame to frame (still a function of time alone: asking for an earlier time starts again from 0).
 */
const paced = (a: Animal) => !!(a.crossings?.length || a.dwell);

/** Which end of its route a walker stands at, at travelled distance d (0 the start, 1 the far end), from the back-and-forth walk's lap. */
function endAt(a: Animal, d: number): 0 | 1 {
  const span = a.length * 2;
  const u = ((d % span) + span) % span;
  return Math.abs(u - a.length) < Math.max(1e-3, a.length * 1e-6) ? 1 : 0;
}
const endDwell = (a: Animal, d: number): number => a.ends?.[endAt(a, d)]?.dwell ?? a.dwell ?? 0;

/**
 * Where a walker is in its errand at a time (D-121): standing at an end (0 the start, 1 the far end) or walking away from one (`from`),
 * so the herd knows whether they are indoors, facing a counter, or carrying what they bought.
 */
export function walkerLeg(a: Animal, time: number): { at: 0 | 1 | null; from: 0 | 1 } {
  const span = a.length * 2;
  if (!paced(a)) {
    const u = (((a.offset + time * a.speed) % span) + span) % span;
    return { at: null, from: u < a.length ? 0 : 1 };
  }
  const c = walkCursor(a, time);
  const u = ((c.d % span) + span) % span;
  if (c.pend && c.at === END) {
    const e = endAt(a, c.d);
    return { at: e, from: e };
  }
  return { at: null, from: u < a.length ? 0 : 1 };
}

/** What a walker has in hand at a time: what they bought at the end they last left (or are leaving), if anything. */
export function carriedBy(a: Animal, time: number): Goods | null {
  if (!a.ends) return null;
  const leg = walkerLeg(a, time);
  // Standing at an end, they still hold what they came with: a purchase is handed over as they turn to go, not before.
  if (leg.at !== null) return a.ends[1 - leg.at]?.buys ?? null;
  return a.ends[leg.from]?.buys ?? null;
}

export function animalPose(a: Animal, time: number): AnimalPose {
  if (!paced(a)) return poseAtDistance(a, a.offset + time * a.speed, true);
  const c = walkCursor(a, time);
  return poseAtDistance(a, c.d, !c.pend);
}

/** How far along its path a walker is at a time (the arc length s), and whether it is walking: for tests and debugging. */
export function walkerProgress(a: Animal, time: number): { s: number; moving: boolean } {
  const span = a.length * 2;
  const d = paced(a) ? walkCursor(a, time) : { d: a.offset + time * a.speed, pend: false };
  const u = ((d.d % span) + span) % span;
  return { s: u <= a.length ? u : span - u, moving: !d.pend };
}

/** Pedestrians may start across while the crossed street's traffic has red and at least this much red is left for them. */
function walkStart(group: 0 | 1, offset: number, t: number, needs: number): number {
  const half = SIGNAL_CYCLE / 2;
  const redFrom = SIGNAL_GREEN + SIGNAL_AMBER;
  const p = (((t + offset - group * half) % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
  const need = Math.min(needs, SIGNAL_CYCLE - redFrom - 1);
  if (p >= redFrom && SIGNAL_CYCLE - p >= need) return t;
  return t + (p < redFrom ? redFrom - p : SIGNAL_CYCLE - p + redFrom);
}

interface Cursor {
  t: number;
  d: number;
  /** Standing at the kerb of crossing `at` (or, for -1, at an end of the route), not yet started on. */
  pend: boolean;
  at: number;
  /** When the walker got there. */
  since: number;
}
const cursors = new WeakMap<Animal, Cursor>();
const events = new WeakMap<Animal, Array<{ u: number; k: number }>>();
/** The event index of a pause at an end of the route. */
const END = -1;

/** Where a walker is at time 0: its offset, unless that is out on a zebra, in which case it starts at that zebra's kerb (and waits for the lights). */
function startOffCrossing(a: Animal, span: number): number {
  const lap = Math.floor(a.offset / span);
  const u = a.offset - lap * span;
  for (const c of a.crossings ?? []) {
    if (u > c.s0 && u < c.s1) return lap * span + c.s0 - 1e-6;
    if (u > span - c.s1 && u < span - c.s0) return lap * span + span - c.s1 - 1e-6;
  }
  return a.offset;
}

function walkCursor(a: Animal, time: number): Cursor {
  const span = a.length * 2;
  let ev = events.get(a);
  if (!ev) {
    // In the back-and-forth walk's own distance u (0 to 2 x length): going out, a crossing starts at s0; coming back, at s1.
    ev = (a.crossings ?? []).flatMap((c, k) => [{ u: c.s0, k }, { u: span - c.s1, k }]);
    // An errand pauses at the far end (u = length) and back at the start (u = span, the start of the next lap).
    if (a.dwell) ev.push({ u: a.length, k: END }, { u: span, k: END });
    ev.sort((p, q) => p.u - q.u);
    events.set(a, ev);
  }
  let c = cursors.get(a);
  if (!c || time < c.t) {
    c = { t: 0, d: startOffCrossing(a, span), pend: false, at: 0, since: 0 };
    cursors.set(a, c);
  }
  for (let guard = 0; guard < 10_000; guard++) {
    if (c.pend) {
      const cr = c.at === END ? null : a.crossings![c.at];
      const go = cr ? walkStart(cr.group, cr.offset, c.t, (cr.s1 - cr.s0) / a.speed + 1) : c.since + endDwell(a, c.d);
      if (go > time) {
        c.t = time;
        return c;
      }
      c.t = go;
      c.pend = false;
      c.d += 1e-6;
    }
    // The next crossing ahead.
    const lap = Math.floor(c.d / span);
    const r = c.d - lap * span;
    const next = ev.find((e) => e.u > r);
    const e = next ?? ev[0];
    const de = (next ? lap : lap + 1) * span + e.u;
    const reach = c.t + (de - c.d) / a.speed;
    if (reach > time) {
      c.d += (time - c.t) * a.speed;
      c.t = time;
      return c;
    }
    c.d = de;
    c.t = reach;
    c.since = reach;
    c.pend = true;
    c.at = e.k;
  }
  return c;
}

/** Where a townsperson's route crosses a signalled junction's zebra: the stretch of path on the stripes, and the light it waits for. */
export function findCrossings(a: Animal, zebras: ReadonlyArray<{ x: number; z: number; ux: number; uz: number; half: number; across: number; group: 0 | 1; offset: number }>): Animal["crossings"] {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const p of a.path) {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    z0 = Math.min(z0, p.z);
    z1 = Math.max(z1, p.z);
  }
  const near = zebras.filter((zb) => zb.x > x0 - 12 && zb.x < x1 + 12 && zb.z > z0 - 12 && zb.z < z1 + 12);
  const out: NonNullable<Animal["crossings"]> = [];
  const STEP = 0.4;
  for (const zb of near) {
    let run: { s0: number; s1: number; a0: number; a1: number } | null = null;
    const flush = () => {
      // Only a walk across the carriageway counts (not along the kerb of it).
      if (run && Math.sign(run.a0) !== Math.sign(run.a1) && Math.abs(run.a1 - run.a0) > zb.across) out.push({ s0: Math.max(0, run.s0 - 0.3), s1: Math.min(a.length, run.s1 + 0.3), group: zb.group, offset: zb.offset });
      run = null;
    };
    for (let s = 0; s <= a.length; s += STEP) {
      const p = pathAt(a, s);
      const dx = p.x - zb.x;
      const dz = p.z - zb.z;
      const along = dx * zb.ux + dz * zb.uz;
      const across = dx * zb.uz - dz * zb.ux;
      if (Math.abs(along) < zb.half && Math.abs(across) < zb.across + 0.6) {
        if (!run) run = { s0: s, s1: s, a0: across, a1: across };
        run.s1 = s;
        run.a1 = across;
      } else flush();
    }
    flush();
  }
  return out.sort((p, q) => p.s0 - q.s0);
}

export interface Cloud {
  x0: number;
  z: number;
  y: number;
  scale: number;
  speed: number;
}

/** A sky's worth of clouds over the town; they drift in x and wrap around, so there is always cloud cover somewhere. */
export function planClouds(bounds: { width: number; depth: number }, count: number): Cloud[] {
  const span = Math.max(bounds.width, bounds.depth);
  return Array.from({ length: count }, (_, i) => {
    const rng = mulberry32(hash32(`cloud:${i}`));
    return { x0: (rng() - 0.5) * span * 2.2, z: (rng() - 0.5) * span * 1.6, y: 90 + rng() * 60 + span * 0.05, scale: 30 + rng() * 40 + span * 0.04, speed: 1.2 + rng() * 1.8 };
  });
}

export function cloudX(c: Cloud, time: number, bounds: { width: number }, span = Math.max(1, bounds.width) * 2.4): number {
  const raw = c.x0 + time * c.speed + span / 2;
  return (((raw % span) + span) % span) - span / 2;
}

export interface Puff {
  x: number;
  y: number;
  z: number;
  scale: number;
}

export const PUFFS_PER_CHIMNEY = 3;

/** One puff of one chimney's smoke: it rises, drifts downwind and swells, then thins to nothing before it restarts. */
export function puff(source: { x: number; y: number; z: number; phase: number }, index: number, time: number): Puff {
  const life = (((time * 0.3 + source.phase + index / PUFFS_PER_CHIMNEY) % 1) + 1) % 1;
  return { x: source.x + life * 1.6, y: source.y + 0.4 + life * 3.2, z: source.z + life * 0.4, scale: Math.sin(Math.PI * Math.min(1, life * 1.15)) * (0.35 + life * 0.55) };
}

/** Which chimneys smoke (a stable subset, at most `max`) and where their tops are. */
export function planSmoke(chimneys: ReadonlyArray<{ id: string; x: number; y: number; z: number }>, max: number): Array<{ x: number; y: number; z: number; phase: number }> {
  if (max <= 0) return [];
  return chimneys
    .map((c) => ({ rank: hash32(`${c.id}#smoke`), c }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, max)
    .map(({ c }) => ({ x: c.x, y: c.y, z: c.z, phase: (hash32(`${c.id}#phase`) % 1000) / 1000 }));
}

/** A pasture: a centre and the heading (rotationY) its gate faces, so the paddock lines up with the nearest street. */
export interface Meadow {
  x: number;
  z: number;
  rot: number;
}

/** Paddock half-extents in its own frame (local +z is the gate side) and where each of its three cows stands. */
export const PADDOCK = { hx: 6.5, hz: 4.8 } as const;
const COW_SLOTS: ReadonlyArray<readonly [number, number]> = [
  [-3, -0.5],
  [2.2, -0.7],
  [-0.4, 2.4],
];

/** Paddock-local (lx along the fence, lz towards the gate) to world, for a meadow turned by `rot`. */
export function paddockToWorld(m: Meadow, lx: number, lz: number): Point {
  const c = Math.cos(m.rot);
  const s = Math.sin(m.rot);
  return { x: m.x + lx * c + lz * s, z: m.z - lx * s + lz * c };
}

/** Whether (x, z) is inside a paddock's fence, or within `pad` of it. */
export function inPaddock(meadows: readonly Meadow[], x: number, z: number, pad = 0): boolean {
  return meadows.some((m) => {
    const dx = x - m.x;
    const dz = z - m.z;
    if (dx * dx + dz * dz > (PADDOCK.hx + PADDOCK.hz + pad) ** 2) return false;
    // Back into the paddock's frame (the inverse of paddockToWorld).
    const c = Math.cos(m.rot);
    const s = Math.sin(m.rot);
    return Math.abs(dx * c - dz * s) < PADDOCK.hx + pad && Math.abs(dx * s + dz * c) < PADDOCK.hz + pad;
  });
}

/** Heading towards the nearest street, so the gate opens onto it; 0 in a town with no streets. */
function towardsRoad(layout: Walkable, x: number, z: number): number {
  let best = Infinity;
  let rot = 0;
  for (const r of layout.roads)
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1];
      const b = r.points[i];
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const len2 = ex * ex + ez * ez || 1;
      const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / len2));
      const px = a.x + ex * t - x;
      const pz = a.z + ez * t - z;
      const d = px * px + pz * pz;
      if (d < best) {
        best = d;
        rot = Math.atan2(px, pz);
      }
    }
  return rot;
}

/** Open pastures: a paddock-sized patch (about 12 units out) clear of every house, prop, landmark and street, picked on a coarse grid by a hash so the choice is deterministic. */
export function planMeadows(layout: Walkable, max: number, extra: ReadonlyArray<{ x: number; z: number; r: number }> = []): Meadow[] {
  if (max <= 0 || !layout.bounds) return [];
  const solid = obstacleIndex(layout, 3, true);
  // The props that are really drawn (trees, stalls, fences) can differ from the layout's own decor list, so callers pass them in.
  const near = new Map<string, Array<{ x: number; z: number; r: number }>>();
  for (const e of extra) {
    const reach = e.r + 12;
    for (let i = Math.floor((e.x - reach) / 20); i <= Math.floor((e.x + reach) / 20); i++)
      for (let j = Math.floor((e.z - reach) / 20); j <= Math.floor((e.z + reach) / 20); j++) (near.get(`${i},${j}`) ?? near.set(`${i},${j}`, []).get(`${i},${j}`)!).push(e);
  }
  const blocked = (x: number, z: number): boolean => solid(x, z) || (near.get(`${Math.floor(x / 20)},${Math.floor(z / 20)}`) ?? []).some((e) => (x - e.x) ** 2 + (z - e.z) ** 2 < e.r * e.r);
  const halfW = layout.bounds.width / 2 - 16;
  const halfD = layout.bounds.depth / 2 - 16;
  const found: Array<{ rank: number; x: number; z: number }> = [];
  for (let gx = -halfW; gx <= halfW; gx += 20)
    for (let gz = -halfD; gz <= halfD; gz += 20) {
      const h = hash32(`meadow:${Math.round(gx)}:${Math.round(gz)}`);
      const x = gx + ((h % 100) / 100 - 0.5) * 8;
      const z = gz + (((h >> 8) % 100) / 100 - 0.5) * 8;
      let clear = !blocked(x, z);
      // Two rings (8 and 12 units out) cover the fence, the cows and the dressing outside it.
      for (let k = 0; clear && k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        clear = !blocked(x + Math.cos(a) * 8, z + Math.sin(a) * 8) && !blocked(x + Math.cos(a) * 12, z + Math.sin(a) * 12);
      }
      if (clear) found.push({ rank: hash32(`meadow-rank:${Math.round(x)}:${Math.round(z)}`), x, z });
    }
  // Greedy pick in rank order, keeping paddocks at least 30 units apart so their fences and dressing never meet.
  const chosen: Array<{ x: number; z: number }> = [];
  for (const f of found.sort((a, b) => a.rank - b.rank)) {
    if (chosen.length >= max) break;
    if (chosen.every((c) => Math.hypot(c.x - f.x, c.z - f.z) >= 30)) chosen.push(f);
  }
  return chosen.map(({ x, z }) => ({ x, z, rot: towardsRoad(layout, x, z) }));
}

const CATTLE_COATS = ["#8a5a3a", "#c98a52", "#3a3a3a", "#e8dccb", "#a0693f"] as const;

/** How far a cow ambles from its spot (paddock units): its own patch of the paddock, so the three never meet and none reaches the fence. */
const COW_ROAM = 0.45;

/**
 * Three cattle per paddock, each grazing its own patch (D-117): a slow amble of a few steps to a fresh tuft, a long pause with the head
 * down, then on to the next. The amble is a cow's pace (well under a person's), and the legs step at that pace (see `gaitRate`).
 */
export function planCattle(meadows: readonly Meadow[]): Animal[] {
  const out: Animal[] = [];
  meadows.forEach((m, mi) => {
    COW_SLOTS.forEach(([lx, lz], i) => {
      const id = `cattle:${mi}:${i}`;
      const rng = mulberry32(hash32(id));
      // A short wandering line through its patch: three tufts, each a little off the last.
      const pts = [0, 1, 2, 3].map((k) => {
        const a = rng() * Math.PI * 2;
        const r = k === 0 ? 0 : COW_ROAM * (0.6 + rng() * 0.4);
        return paddockToWorld(m, lx + Math.cos(a) * r, lz + Math.sin(a) * r * 0.7);
      });
      const { cumulative, length } = measure(pts);
      out.push({ id, path: pts, cumulative, length, speed: 0.28 + rng() * 0.12, offset: rng() * length * 2, lane: 0, scale: 1.1, color: CATTLE_COATS[Math.floor(rng() * CATTLE_COATS.length)], species: "cow", dwell: 7 + rng() * 8 });
    });
  });
  return out;
}

/** How fast an animal's legs step for its walking speed (1 is a dog's trot): a cow ambling takes slow strides, not a gallop (D-117). */
export const gaitRate = (speed: number): number => Math.min(1.3, Math.max(0.18, speed / 1.5));
