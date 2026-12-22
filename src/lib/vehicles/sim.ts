import { CHUNK } from "./chunks";
import { hash32 } from "../layout/random";
import { findJunctions, pointAt, routeRank } from "./routes";
import { roadProfile } from "./profile";
import { signalLight } from "./signals";
import { KINDS, type Junction, type Live, type Pt, type Route, type VehicleSpec, type VehicleState } from "./types";

/** Everything the simulator needs about the roads, built once per layout. */
export interface VehicleWorld {
  routes: Route[];
  junctions: Junction[];
  /** For each route, its junctions with their arc position on it. */
  onRoute: Array<Array<{ j: number; s: number }>>;
  rank: number[];
  /** Traffic lights (D-089): for each route, where a vehicle driving in `dir` stops when its light is not green. */
  stops?: SignalStop[][];
  /** For each junction, whether it is signalled (the lights decide who goes, not the give-way rule). */
  signalled?: boolean[];
}

export interface SignalStop {
  s: number;
  dir: 1 | -1;
  group: 0 | 1;
  /** The junction's clock offset, seconds. */
  offset: number;
}

/** A signalled junction as the simulator needs it: where it is, its clock offset, and each arm's street, direction, stop line and group. */
export interface SignalIn {
  x: number;
  z: number;
  offset: number;
  arms: ReadonlyArray<{ roadId: string; ux: number; uz: number; stop: number; group: 0 | 1 }>;
}

/**
 * Puts the lights on the routes: every arm's stop line becomes a stop on each route of that street that passes it, for the vehicles
 * that drive in toward the junction. Junctions of the route graph at a signalled junction are marked as signalled.
 */
export function attachSignals(world: VehicleWorld, signals: readonly SignalIn[]): VehicleWorld {
  const stops: SignalStop[][] = world.routes.map(() => []);
  for (const j of signals) {
    for (const a of j.arms) {
      const px = j.x + a.ux * a.stop;
      const pz = j.z + a.uz * a.stop;
      world.routes.forEach((route, r) => {
        if (route.roadId !== a.roadId) return;
        let best = Infinity;
        let bs = 0;
        for (let i = 1; i < route.points.length; i++) {
          const p = route.points[i - 1];
          const q = route.points[i];
          const dx = q.x - p.x;
          const dz = q.z - p.z;
          const len2 = dx * dx + dz * dz || 1;
          const t = Math.min(1, Math.max(0, ((px - p.x) * dx + (pz - p.z) * dz) / len2));
          const d = Math.hypot(px - (p.x + dx * t), pz - (p.z + dz * t));
          if (d < best) {
            best = d;
            bs = route.cum[i - 1] + (route.cum[i] - route.cum[i - 1]) * t;
          }
        }
        if (best > 1.5) return;
        const tan = pointAt(route, bs);
        // Driving in toward the junction is driving along -u.
        const dir: 1 | -1 = tan.tx * -a.ux + tan.tz * -a.uz > 0 ? 1 : -1;
        stops[r].push({ s: bs, dir, group: a.group, offset: j.offset });
      });
    }
  }
  const signalled = world.junctions.map((J) => signals.some((j) => Math.hypot(j.x - J.x, j.z - J.z) < 8));
  return { ...world, stops, signalled };
}

export function buildWorld(routes: Route[]): VehicleWorld {
  const junctions = findJunctions(routes);
  const onRoute: VehicleWorld["onRoute"] = routes.map(() => []);
  junctions.forEach((j, ji) => {
    for (const r of j.routes) {
      const route = routes[r];
      let best = Infinity;
      let bs = 0;
      for (let i = 1; i < route.points.length; i++) {
        const a = route.points[i - 1];
        const b = route.points[i];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len2 = dx * dx + dz * dz || 1;
        const t = Math.min(1, Math.max(0, ((j.x - a.x) * dx + (j.z - a.z) * dz) / len2));
        const d = Math.hypot(j.x - (a.x + dx * t), j.z - (a.z + dz * t));
        if (d < best) {
          best = d;
          bs = route.cum[i - 1] + (route.cum[i] - route.cum[i - 1]) * t;
        }
      }
      if (best < 6) onRoute[r].push({ j: ji, s: bs });
    }
  });
  return { routes, junctions, onRoute, rank: routes.map((r) => r.width * 1000 + (routeRank(r) % 997) / 997) };
}

/** Folds a distance travelled back onto a route that is driven end to end and back (ping-pong). */
export function pingPong(s0: number, dir: 1 | -1, dist: number, length: number): { s: number; dir: 1 | -1 } {
  const span = 2 * length;
  const u0 = dir > 0 ? s0 : span - s0;
  const u = (((u0 + dist) % span) + span) % span;
  return u <= length ? { s: u, dir: 1 } : { s: span - u, dir: -1 };
}

const ACCEL = 4.5;
const DECEL = 9;
const LANE_EASE = 3;
const TURN_RATE = 5;

function shortAngle(from: number, to: number): number {
  return ((to - from + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
}

/** Places a vehicle on its route as it would be at time t, driving at 85 percent of cruising speed on average. */
export function activate(spec: VehicleSpec, world: VehicleWorld, t: number, saved?: Live): Live {
  const routeIdx = saved?.route ?? spec.route;
  const route = world.routes[routeIdx];
  const base = saved ? { s: saved.s, dir: saved.dir, t: saved.tSaved } : { s: spec.s0, dir: spec.dir, t: 0 };
  const dist = spec.speed * 0.85 * Math.max(0, t - base.t);
  const f = isLoop(route) ? { s: (((base.s + base.dir * dist) % route.length) + route.length) % route.length, dir: base.dir } : pingPong(base.s, base.dir, dist, route.length);
  const p = pointAt(route, f.s);
  const heading = Math.atan2(p.tx * f.dir, p.tz * f.dir);
  // `lane` is measured to the right of the direction of travel, so keeping right is a positive offset whichever way it drives.
  const lane = laneOffsetFor(spec.kind, route.width);
  const live: Live = { spec, s: f.s, dir: f.dir, v: spec.speed, x: 0, z: 0, heading, state: "drive", lane, waited: 0, odo: saved?.odo ?? 0, tSaved: t, route: routeIdx, lastJ: -1, turns: saved?.turns ?? 0, slipX: 0, slipZ: 0, uturn: -1 };
  place(live, route);
  return live;
}

/** A route that closes on itself (the ring road): driven round and round instead of end to end and back. */
export function isLoop(route: Route): boolean {
  const a = route.points[0];
  const b = route.points[route.points.length - 1];
  return route.length > 60 && Math.hypot(a.x - b.x, a.z - b.z) < 1;
}

/**
 * Where a vehicle is during a U-turn at the end of its route: a half circle to the left, from its lane on one side of the street to its
 * lane on the other, swinging out a little past the end, with the heading turning with it. `l.dir` has already been flipped.
 */
function uturnPose(l: Live, route: Route): void {
  const p = pointAt(route, l.s);
  const off = laneOffsetFor(l.spec.kind, route.width);
  // The old direction of travel and its right-hand side.
  const tx = -p.tx * l.dir;
  const tz = -p.tz * l.dir;
  const rx = -tz;
  const rz = tx;
  const r = Math.max(0.8, (l.lane + off) / 2);
  const mid = (l.lane - off) / 2;
  const a = Math.PI * l.uturn;
  l.x = p.x + rx * (mid + r * Math.cos(a)) + tx * r * Math.sin(a) + l.slipX;
  l.z = p.z + rz * (mid + r * Math.cos(a)) + tz * r * Math.sin(a) + l.slipZ;
  l.heading = Math.atan2(tx, tz) + a;
}

function place(l: Live, route: Route): void {
  const p = pointAt(route, l.s);
  const tx = p.tx * l.dir;
  const tz = p.tz * l.dir;
  // Right of travel: (-tz, tx) in this x-z frame (north is -z, east is +x).
  l.x = p.x - tz * l.lane + l.slipX;
  l.z = p.z + tx * l.lane + l.slipZ;
}

/**
 * Distance of a vehicle's path from the street's centre line. Two-lane streets use the lane centre. A single-lane street is still driven
 * on the right (as far as the vehicle's width allows), so a vehicle coming back passes on the other side of the street instead of
 * retracing its own track.
 */
export function laneOffsetFor(kindName: VehicleSpec["kind"], width: number): number {
  const p = roadProfile(width);
  if (p.lanes === 2) return p.laneOffset;
  return Math.max(0, Math.min(p.carriage / 4, p.carriage / 2 - KINDS[kindName].halfWidth - 0.15));
}

/** Does a vehicle of this kind fit a lane of this route? (A two-lane street's lane is half its carriageway.) */
function fitsRoute(kindName: VehicleSpec["kind"], route: Route): boolean {
  return KINDS[kindName].halfWidth * 2 + 0.2 <= roadProfile(route.width).laneWidth;
}

/**
 * Passing a junction a vehicle may turn into the cross street instead of driving on, so traffic flows round the whole town and is not
 * penned into one folder's street. At the end of a route it turns whenever it can (otherwise it would have to U-turn). A single-lane
 * street takes a turning vehicle only when it is empty, a lane too narrow for the kind is never entered. Choices are hashed from the
 * vehicle's id and how many junctions it has passed, so the same town always moves the same way.
 */
function takeJunction(l: Live, s0: number, ctx: StepContext): boolean {
  const { world } = ctx;
  const route = world.routes[l.route];
  for (const { j, s } of world.onRoute[l.route]) {
    if (j === l.lastJ || (s - s0) * (s - l.s) > 0) continue;
    const J = world.junctions[j];
    const h = hash32(`${l.spec.id}:${l.turns}:${j}`);
    l.turns++;
    l.lastJ = j;
    const atEnd = s < 2 || s > route.length - 2;
    if (!atEnd && h % 100 >= 45) return false;
    const options = J.routes.filter((r) => {
      if (r === l.route || !fitsRoute(l.spec.kind, world.routes[r])) return false;
      if (roadProfile(world.routes[r].width).lanes === 1 && ctx.others.some((o) => o !== l && o.route === r)) return false;
      return world.onRoute[r].some((e) => e.j === j);
    });
    if (options.length === 0) return false;
    const r = options[(h >> 8) % options.length];
    const target = world.routes[r];
    const at = world.onRoute[r].find((e) => e.j === j)!.s;
    const dir: 1 | -1 = at < 2 ? 1 : at > target.length - 2 ? -1 : (h >> 4) % 2 === 0 ? 1 : -1;
    const ox = l.x;
    const oz = l.z;
    l.route = r;
    l.s = at;
    l.dir = dir;
    l.slipX = 0;
    l.slipZ = 0;
    l.lane = laneOffsetFor(l.spec.kind, target.width);
    place(l, target);
    // Carry the jump over as a slip that fades, so the vehicle swings round the corner instead of snapping to the new lane.
    l.slipX = ox - l.x;
    l.slipZ = oz - l.z;
    l.x = ox;
    l.z = oz;
    l.v *= 0.7;
    return true;
  }
  return false;
}

export interface StepContext {
  world: VehicleWorld;
  /** Other live vehicles (the one being stepped is skipped). */
  others: readonly Live[];
  /** People and the player: vehicles stop for them. */
  walkers: readonly Pt[];
  /** Scene clock, seconds: the traffic lights' time. Without it lights are ignored. */
  t?: number;
}

/** Advances one vehicle by dt: curves slow it, junctions are taken in turns, walkers and the car in front make it stop. */
export function step(l: Live, dt: number, ctx: StepContext): void {
  const { world } = ctx;
  const route = world.routes[l.route];
  const kind = KINDS[l.spec.kind];
  if (l.uturn >= 0) {
    // Turning round: an unhurried half circle, then on its way again in the lane on the other side.
    const off = laneOffsetFor(l.spec.kind, route.width);
    const r = Math.max(0.8, (l.lane + off) / 2);
    l.v = Math.max(1.2, l.spec.speed * 0.45);
    l.odo += l.v * dt;
    l.uturn = Math.min(1, l.uturn + (dt * l.v) / (Math.PI * r));
    const fade = Math.exp(-dt * 3.5);
    l.slipX *= fade;
    l.slipZ *= fade;
    uturnPose(l, route);
    l.state = "turn";
    if (l.uturn >= 1) {
      l.uturn = -1;
      // Carry what is left of the swing into the lane as a fading slip, so leaving the turn is smooth.
      const ox = l.x;
      const oz = l.z;
      l.lane = off;
      place(l, route);
      l.slipX += ox - l.x;
      l.slipZ += oz - l.z;
      l.x = ox;
      l.z = oz;
    }
    return;
  }
  let target = l.spec.speed;
  let state = "drive" as VehicleState;

  // Curves: slow down by how much the road turns in the next few units.
  const a = pointAt(route, l.s);
  const b = pointAt(route, l.s + l.dir * (4 + l.v * 0.8));
  const turn = Math.abs(shortAngle(Math.atan2(a.tx, a.tz), Math.atan2(b.tx, b.tz)));
  target *= 1 - Math.min(0.55, turn * 0.7);

  const hx = Math.sin(l.heading);
  const hz = Math.cos(l.heading);
  const brake = (dist: number, st: VehicleState, margin = 0) => {
    // Speed that lets it stop `margin` before the thing at distance `dist`.
    const room = Math.max(0, dist - margin);
    const vmax = Math.sqrt(2 * DECEL * 0.7 * room);
    if (vmax < target) {
      target = vmax;
      state = st;
    }
  };

  // Walkers ahead.
  for (const w of ctx.walkers) {
    const dx = w.x - l.x;
    const dz = w.z - l.z;
    const along = dx * hx + dz * hz;
    if (along <= 0 || along > 24) continue;
    if (Math.abs(dx * hz - dz * hx) < kind.halfWidth + 1.0) brake(along, "pedestrian", kind.length / 2 + 1.5);
  }

  // Vehicle ahead on the same route in the same direction.
  for (const o of ctx.others) {
    if (o === l || o.route !== l.route || o.dir !== l.dir) continue;
    const gap = (o.s - l.s) * l.dir - kind.length / 2 - KINDS[o.spec.kind].length / 2;
    if (gap > -1 && gap < 14) {
      brake(Math.max(0, gap), "queue", 1.2);
      if (gap < 8) target = Math.min(target, o.v + 0.2);
    }
  }

  // Traffic lights: stop at the line on red, and on amber unless it is too close to stop comfortably (then it carries on through).
  const stops = world.stops?.[l.route];
  if (stops && ctx.t !== undefined) {
    for (const st of stops) {
      if (st.dir !== l.dir) continue;
      let along = (st.s - l.s) * l.dir;
      if (isLoop(route)) along = ((along % route.length) + route.length) % route.length;
      // Already at or over the line: it is in the junction, and goes on.
      if (along < kind.length / 2 + 0.2 || along > 45) continue;
      const light = signalLight(st.group, ctx.t + st.offset);
      if (light === "green") continue;
      if (light === "amber" && along - kind.length / 2 < (l.v * l.v) / (2 * DECEL * 0.7) + 0.5) continue;
      brake(along, "signal", kind.length / 2 + 0.3);
    }
  }

  // Junctions ahead: wait for a vehicle inside, or (where there are no lights) for one with priority that is about to enter.
  if (l.waited < 5) {
    for (const { j, s } of world.onRoute[l.route]) {
      const along = (s - l.s) * l.dir;
      if (along < 5.5 || along > 22) continue;
      const J = world.junctions[j];
      const lit = world.signalled?.[j] ?? false;
      let must = false;
      for (const o of ctx.others) {
        if (o === l || o.route === l.route || !J.routes.includes(o.route)) continue;
        const d = Math.hypot(o.x - J.x, o.z - J.z);
        if (d < 5.5) must = true;
        else if (!lit && d < 15 && o.v > 0.3 && world.rank[o.route] > world.rank[l.route] && o.state !== "yield") must = true;
        if (must) break;
      }
      if (must) brake(along, "yield", 6.5);
    }
  }

  const dv = target - l.v;
  l.v = Math.max(0, l.v + Math.max(-DECEL * dt, Math.min(ACCEL * dt, dv)));
  l.waited = state === "yield" && l.v < 0.2 ? l.waited + dt : state === "yield" ? l.waited : 0;
  l.state = state;

  const s0 = l.s;
  l.s += l.dir * l.v * dt;
  l.odo += l.v * dt;
  if (isLoop(route)) l.s = ((l.s % route.length) + route.length) % route.length;
  else l.s = Math.min(route.length, Math.max(0, l.s));
  if (l.lastJ >= 0) {
    const J = world.junctions[l.lastJ];
    if (Math.hypot(l.x - J.x, l.z - J.z) > 9) l.lastJ = -1;
  }
  const turned = takeJunction(l, s0, ctx);
  if (!turned && !isLoop(route) && (l.s >= route.length || l.s <= 0)) {
    // End of the clear stretch with no street to turn into: a U-turn, onto the other side of the street.
    l.s = Math.min(route.length, Math.max(0, l.s));
    l.dir = (l.dir * -1) as 1 | -1;
    l.uturn = 0;
    uturnPose(l, route);
    l.state = "turn";
    return;
  }
  // After a turn the vehicle is on another route: lane, position and heading all follow that one.
  const cur = world.routes[l.route];
  const off = laneOffsetFor(l.spec.kind, cur.width);
  const fade = Math.exp(-dt * 3.5);
  l.slipX *= fade;
  l.slipZ *= fade;
  const laneTarget = off;
  l.lane += (laneTarget - l.lane) * Math.min(1, LANE_EASE * dt);
  if (Math.abs(l.lane - laneTarget) > 0.15 && state === "drive") l.state = "turn";
  place(l, cur);
  const p = pointAt(cur, l.s);
  const want = Math.atan2(p.tx * l.dir, p.tz * l.dir);
  l.heading += shortAngle(l.heading, want) * Math.min(1, TURN_RATE * dt);
}

/** Vehicles whose position at time t falls inside chunk (cx, cz): what the loader would spawn there. */
export function vehiclesInChunk(world: VehicleWorld, specs: readonly VehicleSpec[], cx: number, cz: number, t: number): VehicleSpec[] {
  return specs.filter((sp) => {
    const l = activate(sp, world, t);
    return Math.floor(l.x / CHUNK) === cx && Math.floor(l.z / CHUNK) === cz;
  });
}
