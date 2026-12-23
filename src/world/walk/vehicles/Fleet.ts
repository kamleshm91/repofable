import { Group } from "three";
import { hash32 } from "@/lib/layout/random";
import { activate, CHUNK, freeBayNear, initialOccupancy, KINDS, pickBorrow, planBays, routeEntry, step, takenBayNear, UNITS_PER_M, type Bay, type Live, type ParkedSpec, type Pt, type VehicleSpec } from "@/lib/vehicles";
import type { LotLayout } from "@/types";
import { oneWayWalker, walkDone, type Animal } from "../../life";
import type { RoadGraph } from "../../roadGraph";
import type { VehiclePlan } from "../vehiclePlan";
import { dustQueue } from "../Dust";
import { streetFolk } from "../herd";
import { doorStep } from "../tripPlan";
import { buildRig, driverLook, poseRig, type Rig } from "./models";
import { parkedBoxes, parkedFootprint } from "./parkedBoxes";

export interface FleetConfig {
  maxActive: number;
  maxParked: number;
  shadows: boolean;
  /** Townspeople borrowing parked vehicles at once (D-105); 0 for none. */
  borrowers?: number;
}

/** The streets people walk and the houses they come from and go home to (D-105). Without it nobody borrows and drivers vanish. */
export interface FleetTown {
  graph: RoadGraph;
  lots: LotLayout[];
}

/** Seconds between townspeople setting off to borrow a parked vehicle, how long they drive, and how long pulling in or out takes. */
const BORROW_EVERY = 7;
const DRIVE_MIN = 30;
const DRIVE_SPAN = 50;
const MANOEUVRE = 2.4;
/** How far a driver on foot will walk to another parked vehicle, and how far from a door a borrower sets off. */
const FETCH_REACH = 160;
const DOOR_REACH = 70;

/** A person on foot with somewhere to be, or a borrowed vehicle on the road. */
type Job =
  | { kind: "fetch"; walker: Animal; bay: Bay; cw: number }
  | { kind: "home"; walker: Animal }
  | { kind: "drive"; spec: VehicleSpec; until: number };

/** A vehicle pulling out of a bay into its lane, or in from its lane: eased from one pose to the other, then handed on. */
interface Move {
  rig: Rig;
  kind: VehicleSpec["kind"];
  cw: number;
  from: { x: number; z: number; h: number };
  to: { x: number; z: number; h: number };
  t0: number;
  done: (t: number) => void;
}

const VILLAGERS = ["villager-a", "villager-b", "villager-c", "villager-d"] as const;

/** What F3 shows and the tests read through window.__vehicles. */
export const vehicleDebug = {
  planned: 0,
  parkedPlanned: 0,
  active: 0,
  parkedActive: 0,
  simRadius: 0,
  perChunk: {} as Record<string, { active: number; parked: number }>,
  list: [] as Array<{ id: string; kind: string; state: string; v: number; x: number; z: number; d: number }>,
  /** Moving vehicles inside the camera view, written by the layer. */
  inView: 0,
  /** Borrowing (D-105): people walking to a parked vehicle, borrowed vehicles on the road, people walking home, vehicles pulling in or out. */
  trips: { fetch: 0, drive: 0, home: 0, moves: 0, borrowed: 0, parkedAgain: 0, displaced: 0 },
  pooled: 0,
  created: 0,
  disposed: 0,
};

/** The running town's fleet, so the courier's interaction code can find a vehicle to ride (set by the layer). */
export const fleetHandle: { current: Fleet | null } = { current: null };

export interface Mountable {
  id: string;
  kind: VehicleSpec["kind"];
  colorway: number;
  x: number;
  z: number;
  heading: number;
}

interface View {
  rig: Rig;
  live: Live | null;
  parked: ParkedSpec | null;
  dust: number;
  phase: number;
  /** Last heading and the eased front-wheel angle (ambient vehicles only). */
  prevHeading: number;
  steer: number;
}

/** Pool key: a rig is reused only for the same kind, colours and driver (a borrower keeps their own clothes, D-105). */
const rigKey = (kind: string, cw: number, parked: boolean, driver: number) => `${kind}:${cw}:${parked ? 1 : driver}:${parked ? 1 : 0}`;
const keyOf = new WeakMap<Rig, string>();

/**
 * Owns the traffic of one town: decides which vehicles are near enough to simulate (a ring around the player that grows with
 * speed), steps them, poses their rigs and pools the rigs. Everything outside the ring costs nothing; it is advanced
 * analytically when it comes back, so the town looks the same wherever you look from. Plain class: the frame loop stays out of React.
 */
export class Fleet {
  readonly root = new Group();
  private views = new Map<string, View>();
  private saved = new Map<string, Live>();
  private pool = new Map<string, Rig[]>();
  private lastScan = -1;
  private walkers: Pt[] = [];
  /** Ids the courier has taken: never drawn or simulated again. */
  private claimed = new Set<string>();
  /** The bays and who stands in them (D-105), bays someone is walking to or pulling into, and the trips under way. */
  private bays: Bay[];
  private occ: Map<string, ParkedSpec | null>;
  private reserved = new Set<string>();
  private dynamic: VehicleSpec[] = [];
  /** Whose clothes the driver of a borrowed vehicle wears (a colorway), when not the vehicle's own. */
  private driverOf = new Map<string, number>();
  private jobs: Job[] = [];
  private moves: Move[] = [];
  private nextBorrow = 3;
  private tick = 0;
  private serial = 0;
  private now = 0;
  private doors: Pt[];

  constructor(private plan: VehiclePlan, public cfg: FleetConfig, private town: FleetTown | null = null) {
    this.root.name = "vehicles";
    vehicleDebug.planned = plan.specs.length;
    vehicleDebug.parkedPlanned = plan.parked.length;
    vehicleDebug.trips = { fetch: 0, drive: 0, home: 0, moves: 0, borrowed: 0, parkedAgain: 0, displaced: 0 };
    this.bays = planBays(plan.pads);
    this.occ = initialOccupancy(this.bays, plan.parked);
    this.doors = town ? town.lots.map((l) => doorStep(l)) : [];
  }

  private acquire(kind: VehicleSpec["kind"], cw: number, parked: boolean, driver = cw): Rig {
    const key = rigKey(kind, cw, parked, driver);
    const rig = this.pool.get(key)?.pop() ?? (vehicleDebug.created++, buildRig(kind, cw, parked, driver === cw ? undefined : driverLook(driver)));
    keyOf.set(rig, key);
    rig.root.traverse((o) => {
      if ("castShadow" in o) o.castShadow = this.cfg.shadows;
    });
    this.root.add(rig.root);
    return rig;
  }

  private release(rig: Rig) {
    this.root.remove(rig.root);
    const key = keyOf.get(rig) ?? "";
    const list = this.pool.get(key);
    if (list) list.push(rig);
    else this.pool.set(key, [rig]);
  }

  /** Radius of the simulated ring around the player: grows with speed so a fast ride never outruns the traffic it is about to meet. */
  simRadius(speed: number): number {
    return 140 + Math.min(260, speed * 5);
  }

  /** One frame. `player` is where the camera's subject is; `walkers` are people the vehicles must stop for. */
  update(t: number, dt: number, player: { x: number; z: number; speed: number }, walkers: readonly Pt[]) {
    const { world } = this.plan;
    this.now = t;
    const R = this.simRadius(player.speed);
    this.errands(t, player, R);
    if (t - this.lastScan > 0.35 || this.lastScan < 0) {
      this.lastScan = t;
      this.scan(t, player, R);
    }
    // People walking to or from a vehicle are in the road as much as anyone (they are drawn first, so usually among `walkers` too).
    this.walkers = [{ x: player.x, z: player.z }, ...walkers];
    const live: Live[] = [];
    for (const v of this.views.values()) if (v.live) live.push(v.live);
    const step_dt = Math.min(dt, 1 / 15);
    for (const v of this.views.values()) {
      const l = v.live;
      if (!l) continue;
      step(l, step_dt, { world, others: live, walkers: this.walkers, t });
      v.rig.root.position.set(l.x, 0, l.z);
      v.rig.root.rotation.y = l.heading;
      // The front wheel follows the turn: steer is the heading's rate of change, eased, and capped so a bend never twists the fork round.
      const turnRate = Math.atan2(Math.sin(l.heading - v.prevHeading), Math.cos(l.heading - v.prevHeading)) / Math.max(step_dt, 1e-3);
      v.prevHeading = l.heading;
      v.steer += (Math.max(-0.5, Math.min(0.5, turnRate * 0.18)) - v.steer) * Math.min(1, 8 * step_dt);
      poseRig(v.rig, l.odo, l.v, t, v.steer, v.phase);
      // Dust puffs from the rear on cobble and dirt, in proportion to speed.
      v.dust += l.v * step_dt;
      if (v.dust > 5 && l.v > 1.5) {
        v.dust = 0;
        dustQueue.push({ x: l.x - Math.sin(l.heading) * 2, z: l.z - Math.cos(l.heading) * 2, big: l.v > 6 });
      }
    }
  }

  private scan(t: number, player: { x: number; z: number }, R: number) {
    const { world } = this.plan;
    const specs = this.dynamic.length ? [...this.plan.specs, ...this.dynamic] : this.plan.specs;
    const parked = this.parkedNow();
    // Moving vehicles: where would each be now? Keep the nearest `maxActive` inside the ring (and a little more once active, so the edge does not flicker).
    const cands: Array<{ spec: VehicleSpec; d: number; l: Live }> = [];
    for (const spec of specs) {
      if (this.claimed.has(spec.id)) continue;
      const view = this.views.get(spec.id);
      const l = view?.live ?? activate(spec, world, t, this.saved.get(spec.id));
      const d = Math.hypot(l.x - player.x, l.z - player.z);
      if (d < (view ? R * 1.2 : R)) cands.push({ spec, d, l });
    }
    cands.sort((a, b) => a.d - b.d);
    const keep = new Set(cands.slice(0, this.cfg.maxActive).map((c) => c.spec.id));
    for (const [id, view] of this.views) {
      if (view.live && !keep.has(id)) {
        this.saved.set(id, { ...view.live, tSaved: t });
        this.release(view.rig);
        this.views.delete(id);
        vehicleDebug.disposed++;
      }
    }
    for (const c of cands.slice(0, this.cfg.maxActive)) {
      if (this.views.has(c.spec.id)) continue;
      const rig = this.acquire(c.spec.kind, c.spec.colorway % 6, false, this.driverOf.get(c.spec.id));
      this.views.set(c.spec.id, { rig, live: c.l, parked: null, dust: 0, phase: c.spec.seed % 100, prevHeading: c.l.heading, steer: 0 });
    }

    // Parked set dressing: the nearest ones, drawn static.
    const near = parked.filter((p) => !this.claimed.has(p.id)).map((p) => ({ p, d: Math.hypot(p.x - player.x, p.z - player.z) })).filter((c) => c.d < R).sort((a, b) => a.d - b.d).slice(0, this.cfg.maxParked);
    const want = new Set(near.map((c) => c.p.id));
    for (const [id, view] of this.views) {
      if (view.parked && !want.has(id)) {
        this.release(view.rig);
        this.views.delete(id);
      }
    }
    for (const { p } of near) {
      if (this.views.has(p.id)) continue;
      const rig = this.acquire(p.kind, p.colorway % 6, true);
      rig.root.position.set(p.x, 0, p.z);
      rig.root.rotation.y = p.rotationY;
      poseRig(rig, 0, 0, 0, 0, 0);
      this.views.set(p.id, { rig, live: null, parked: p, dust: 0, phase: 0, prevHeading: 0, steer: 0 });
    }

    // Debug numbers.
    vehicleDebug.simRadius = R;
    const per: Record<string, { active: number; parked: number }> = {};
    const list: typeof vehicleDebug.list = [];
    let a = 0;
    let pk = 0;
    for (const [id, v] of this.views) {
      const x = v.live?.x ?? v.parked?.x ?? 0;
      const z = v.live?.z ?? v.parked?.z ?? 0;
      const key = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
      const slot = (per[key] ??= { active: 0, parked: 0 });
      if (v.live) {
        slot.active++;
        a++;
        list.push({ id, kind: v.live.spec.kind, state: v.live.state, v: Math.round(v.live.v * 10) / 10, x: Math.round(x), z: Math.round(z), d: Math.round(Math.hypot(x - player.x, z - player.z)) });
      } else {
        slot.parked++;
        pk++;
      }
    }
    vehicleDebug.active = a;
    vehicleDebug.parkedActive = pk;
    vehicleDebug.perChunk = per;
    vehicleDebug.list = list.sort((x, y) => x.d - y.d);
    vehicleDebug.pooled = [...this.pool.values()].reduce((s, l) => s + l.length, 0);
  }

  /** The nearest vehicle on the street (moving or parked) within `reach` of a point, for the courier to climb onto. */
  nearest(x: number, z: number, reach: number): Mountable | null {
    let best: Mountable | null = null;
    let bd = reach;
    for (const [id, v] of this.views) {
      const px = v.live?.x ?? v.parked?.x ?? 0;
      const pz = v.live?.z ?? v.parked?.z ?? 0;
      const d = Math.hypot(px - x, pz - z);
      if (d >= bd) continue;
      const spec = v.live?.spec ?? v.parked;
      if (!spec) continue;
      bd = d;
      best = { id, kind: spec.kind, colorway: spec.colorway % 6, x: px, z: pz, heading: v.live?.heading ?? v.parked?.rotationY ?? 0 };
    }
    return best;
  }

  /**
   * Takes a vehicle off the street: its rig goes back to the pool and the scan skips it from now on. A parked one leaves its bay empty.
   * One that was being driven leaves its driver standing on the footpath (D-105), who walks off to the nearest parked vehicle to borrow
   * it instead (or home, when there is none near).
   */
  claim(id: string) {
    this.claimed.add(id);
    for (const [bay, p] of this.occ)
      if (p?.id === id) {
        this.occ.set(bay, null);
        parkedBoxes.remove(id);
      }
    const view = this.views.get(id);
    const live = view?.live ?? null;
    this.dynamic = this.dynamic.filter((d) => d.id !== id);
    this.jobs = this.jobs.filter((j) => !(j.kind === "drive" && j.spec.id === id));
    if (live) this.displace(live, this.now);
    if (!view) return;
    this.release(view.rig);
    this.views.delete(id);
  }

  /** The vehicles standing in bays now. */
  private parkedNow(): ParkedSpec[] {
    const out: ParkedSpec[] = [];
    for (const p of this.occ.values()) if (p) out.push(p);
    return out;
  }

  /** A townsperson in the clothes of the driver of a vehicle of colorway `cw`, so the one who gets out is the one who sat there. */
  private lookFor(cw: number, id: string): Pick<Animal, "scale" | "color" | "species" | "outfit"> {
    const l = driverLook(cw);
    return { scale: 1.1, color: l.shirt, species: VILLAGERS[hash32(id) % VILLAGERS.length], outfit: [l.shirt, l.hat, l.trousers] };
  }

  private nearestDoor(x: number, z: number, reach: number): Pt | null {
    let best: Pt | null = null;
    let bd = reach;
    for (const d of this.doors) {
      const dd = Math.hypot(d.x - x, d.z - z);
      if (dd < bd) {
        bd = dd;
        best = d;
      }
    }
    return best;
  }

  private addWalker(a: Animal) {
    streetFolk.list = [...streetFolk.list, a];
    streetFolk.version++;
  }

  private dropWalker(a: Animal) {
    streetFolk.list = streetFolk.list.filter((w) => w !== a);
    streetFolk.version++;
  }

  /** Someone walking from `from` home to the nearest door (no job when there is no town or no door near). */
  private walkHome(from: Pt, cw: number, t: number) {
    if (!this.town) return;
    const door = this.nearestDoor(from.x, from.z, DOOR_REACH * 2);
    if (!door) return;
    const id = `walker:${this.serial++}`;
    const w = oneWayWalker(this.town.graph, from, door, id, this.lookFor(cw, id), this.town.lots, t);
    if (!w) return;
    this.addWalker(w);
    this.jobs.push({ kind: "home", walker: w });
  }

  /** The driver of a vehicle the courier took steps out on its kerb side and walks to the nearest parked vehicle (or home). */
  private displace(l: Live, t: number) {
    if (!this.town) return;
    vehicleDebug.trips.displaced++;
    const half = KINDS[l.spec.kind].halfWidth + 1.4;
    // Right of travel (-cos h, sin h): vehicles keep right, so that is the kerb.
    const from = { x: l.x - Math.cos(l.heading) * half, z: l.z + Math.sin(l.heading) * half };
    const cw = this.driverOf.get(l.spec.id) ?? l.spec.colorway % 6;
    this.driverOf.delete(l.spec.id);
    const bay = this.cfg.borrowers ? takenBayNear(this.bays, this.occ, this.reserved, from.x, from.z, FETCH_REACH) : null;
    if (bay) {
      const id = `walker:${this.serial++}`;
      const w = oneWayWalker(this.town.graph, from, bay.door, id, this.lookFor(cw, id), this.town.lots, t);
      if (w) {
        this.reserved.add(bay.id);
        this.addWalker(w);
        this.jobs.push({ kind: "fetch", walker: w, bay, cw });
        return;
      }
    }
    this.walkHome(from, cw, t);
  }

  /**
   * Townspeople and the parked vehicles (D-105): every BORROW_EVERY seconds, while fewer than `borrowers` are at it, someone walks from
   * their door to a parked vehicle in sight, pulls out and drives round the town for a while, then pulls into the first free bay they pass
   * and walks to the nearest door. Advanced every frame; the choices are hashed from a counter, so a session plays out the same way.
   */
  private errands(t: number, player: Pt, R: number) {
    const { world } = this.plan;
    const busy = this.jobs.filter((j) => j.kind !== "home").length;
    if (this.town && (this.cfg.borrowers ?? 0) > 0 && t >= this.nextBorrow) {
      this.nextBorrow = t + BORROW_EVERY;
      if (busy < (this.cfg.borrowers ?? 0)) {
        const bay = pickBorrow(this.bays, this.occ, this.reserved, player, this.tick++);
        const door = bay ? this.nearestDoor(bay.door.x, bay.door.z, DOOR_REACH) : null;
        const parked = bay ? this.occ.get(bay.id) : null;
        if (bay && door && parked && !this.claimed.has(parked.id)) {
          const id = `walker:${this.serial++}`;
          const w = oneWayWalker(this.town.graph, door, bay.door, id, this.lookFor(parked.colorway % 6, id), this.town.lots, t);
          if (w) {
            this.reserved.add(bay.id);
            this.addWalker(w);
            this.jobs.push({ kind: "fetch", walker: w, bay, cw: parked.colorway % 6 });
          }
        }
      }
    }

    const keep: Job[] = [];
    for (const job of this.jobs) {
      if (job.kind === "home") {
        if (walkDone(job.walker, t)) this.dropWalker(job.walker);
        else keep.push(job);
        continue;
      }
      if (job.kind === "fetch") {
        if (!walkDone(job.walker, t)) {
          keep.push(job);
          continue;
        }
        this.dropWalker(job.walker);
        this.reserved.delete(job.bay.id);
        const parked = this.occ.get(job.bay.id);
        const entry = parked ? routeEntry(world, job.bay, parked.kind) : null;
        // The courier got there first (or no street it fits is near): they walk home instead.
        if (!parked || !entry || this.claimed.has(parked.id)) {
          this.walkHome(job.bay.door, job.cw, t);
          continue;
        }
        keep.push(this.pullOut(job.bay, parked, entry, t, job.cw));
        continue;
      }
      // Driving: once its time is up, it pulls into the first free bay it passes.
      if (t < job.until) {
        keep.push(job);
        continue;
      }
      const view = this.views.get(job.spec.id);
      if (view?.live) {
        const l = view.live;
        const bay = l.uturn < 0 ? freeBayNear(this.bays, this.occ, this.reserved, l.x, l.z, 14, l.spec.kind) : null;
        if (bay) this.pullIn(job.spec, view, bay, t);
        else keep.push(job);
        continue;
      }
      // Off out of sight for long after its time: it parks somewhere out of sight too.
      if (t > job.until + 90) {
        const l = activate(job.spec, world, t, this.saved.get(job.spec.id));
        const bay = this.bays
          .filter((b) => !this.occ.get(b.id) && !this.reserved.has(b.id) && Math.hypot(b.x - player.x, b.z - player.z) > R)
          .sort((a, b) => Math.hypot(a.x - l.x, a.z - l.z) - Math.hypot(b.x - l.x, b.z - l.z) || (a.id < b.id ? -1 : 1))
          .find((b) => KINDS[job.spec.kind].length <= b.fits + 0.5);
        if (bay) {
          this.park(bay, job.spec, l.heading);
          this.dynamic = this.dynamic.filter((d) => d.id !== job.spec.id);
          this.saved.delete(job.spec.id);
          continue;
        }
      }
      keep.push(job);
    }
    this.jobs = keep;

    // Pulling in and out: eased between the bay and the lane, wheels turning, then handed on.
    this.moves = this.moves.filter((m) => {
      const u = Math.min(1, (t - m.t0) / MANOEUVRE);
      const e = u * u * (3 - 2 * u);
      const x = m.from.x + (m.to.x - m.from.x) * e;
      const z = m.from.z + (m.to.z - m.from.z) * e;
      const dh = Math.atan2(Math.sin(m.to.h - m.from.h), Math.cos(m.to.h - m.from.h));
      m.rig.root.position.set(x, 0, z);
      m.rig.root.rotation.y = m.from.h + dh * e;
      poseRig(m.rig, Math.hypot(x - m.from.x, z - m.from.z), 1.5, t, 0, 0);
      if (u < 1) return true;
      m.done(t);
      return false;
    });

    const tr = vehicleDebug.trips;
    tr.fetch = this.jobs.filter((j) => j.kind === "fetch").length;
    tr.drive = this.jobs.filter((j) => j.kind === "drive").length;
    tr.home = this.jobs.filter((j) => j.kind === "home").length;
    tr.moves = this.moves.length;
  }

  /** A borrowed vehicle leaves its bay: the bay empties, the vehicle eases out into its lane and joins the traffic. */
  private pullOut(bay: Bay, parked: ParkedSpec, entry: NonNullable<ReturnType<typeof routeEntry>>, t: number, driver: number): Job {
    const { world } = this.plan;
    vehicleDebug.trips.borrowed++;
    this.occ.set(bay.id, null);
    parkedBoxes.remove(parked.id);
    const pv = this.views.get(parked.id);
    if (pv?.parked) {
      this.release(pv.rig);
      this.views.delete(parked.id);
    }
    const [lo, hi] = KINDS[parked.kind].speed;
    const id = `borrowed:${this.serial++}`;
    // Seeds stay under 1e9 like the planned ones: the simulator's junction choices shift them as signed 32-bit integers.
    const g = hash32(id);
    const spec: VehicleSpec = { id, kind: parked.kind, route: entry.route, s0: entry.s, dir: entry.dir, speed: (lo + ((g % 100) / 100) * (hi - lo)) * UNITS_PER_M, colorway: parked.colorway, seed: g % 1e9 };
    const stub = { route: entry.route, s: entry.s, dir: entry.dir, tSaved: t, odo: 0, turns: 0 } as Live;
    const lane = activate(spec, world, t, stub);
    const cw = parked.colorway % 6;
    this.driverOf.set(id, driver);
    const rig = this.acquire(parked.kind, cw, false, driver);
    this.moves.push({
      rig,
      kind: parked.kind,
      cw,
      from: { x: parked.x, z: parked.z, h: parked.rotationY },
      to: { x: lane.x, z: lane.z, h: lane.heading },
      t0: t,
      done: (tEnd) => {
        if (this.claimed.has(id)) {
          this.release(rig);
          return;
        }
        const live = activate(spec, world, tEnd, { ...stub, tSaved: tEnd });
        this.views.set(id, { rig, live, parked: null, dust: 0, phase: g % 100, prevHeading: live.heading, steer: 0 });
        this.dynamic.push(spec);
      },
    });
    return { kind: "drive", spec, until: t + MANOEUVRE + DRIVE_MIN + (g % DRIVE_SPAN) };
  }

  /** A borrowed vehicle pulls into a free bay; its driver gets out and walks home. */
  private pullIn(spec: VehicleSpec, view: View, bay: Bay, t: number) {
    const l = view.live!;
    this.views.delete(spec.id);
    this.saved.delete(spec.id);
    this.dynamic = this.dynamic.filter((d) => d.id !== spec.id);
    this.reserved.add(bay.id);
    const h = this.bayHeading(bay, l.heading);
    const cw = spec.colorway % 6;
    const driver = this.driverOf.get(spec.id) ?? cw;
    this.driverOf.delete(spec.id);
    this.moves.push({
      rig: view.rig,
      kind: spec.kind,
      cw,
      from: { x: l.x, z: l.z, h: l.heading },
      to: { x: bay.x, z: bay.z, h },
      t0: t,
      done: (tEnd) => {
        this.release(view.rig);
        this.reserved.delete(bay.id);
        this.park(bay, spec, h);
        vehicleDebug.trips.parkedAgain++;
        this.walkHome(bay.door, driver, tEnd);
      },
    });
  }

  /** Which way a vehicle stands in a bay: a lay-by either way along the street (the way it came), a car park nose in. */
  private bayHeading(bay: Bay, heading: number): number {
    if (bay.kind !== "layby") return bay.rotationY;
    const d = Math.cos(heading - bay.rotationY);
    return d >= 0 ? bay.rotationY : bay.rotationY + Math.PI;
  }

  /** A vehicle now stands in a bay: drawn by the scan as parked set dressing, solid to the courier. */
  private park(bay: Bay, spec: VehicleSpec, heading: number) {
    const p: ParkedSpec = { id: `${bay.id}#${this.serial++}`, kind: spec.kind, x: bay.x, z: bay.z, rotationY: this.bayHeading(bay, heading), colorway: spec.colorway, near: "borrowed" };
    this.occ.set(bay.id, p);
    parkedBoxes.put(p.id, parkedFootprint(p));
    // Drawn at once (the next scan would leave the bay looking empty for a moment).
    const rig = this.acquire(p.kind, p.colorway % 6, true);
    rig.root.position.set(p.x, 0, p.z);
    rig.root.rotation.y = p.rotationY;
    poseRig(rig, 0, 0, 0, 0, 0);
    this.views.set(p.id, { rig, live: null, parked: p, dust: 0, phase: 0, prevHeading: 0, steer: 0 });
  }

  /** Positions of live moving vehicles (for the minimap, tests and audits). */
  positions(): Array<{ id: string; x: number; z: number; kind: string }> {
    const out: Array<{ id: string; x: number; z: number; kind: string }> = [];
    for (const [id, v] of this.views) if (v.live) out.push({ id, x: v.live.x, z: v.live.z, kind: v.live.spec.kind });
    return out;
  }

  dispose() {
    for (const j of this.jobs) if (j.kind !== "drive") this.dropWalker(j.walker);
    this.jobs = [];
    this.moves = [];
    this.root.removeFromParent();
    this.views.clear();
    this.pool.clear();
    this.saved.clear();
  }
}
