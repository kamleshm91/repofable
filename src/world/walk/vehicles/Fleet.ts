import { Group } from "three";
import { activate, CHUNK, step, type Live, type ParkedSpec, type Pt, type VehicleSpec } from "@/lib/vehicles";
import type { VehiclePlan } from "../vehiclePlan";
import { dustQueue } from "../Dust";
import { buildRig, poseRig, type Rig } from "./models";

export interface FleetConfig {
  maxActive: number;
  maxParked: number;
  shadows: boolean;
}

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

const rigKey = (kind: string, cw: number, parked: boolean) => `${kind}:${cw}:${parked ? 1 : 0}`;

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

  constructor(private plan: VehiclePlan, public cfg: FleetConfig) {
    this.root.name = "vehicles";
    vehicleDebug.planned = plan.specs.length;
    vehicleDebug.parkedPlanned = plan.parked.length;
  }

  private acquire(kind: VehicleSpec["kind"], cw: number, parked: boolean): Rig {
    const key = rigKey(kind, cw, parked);
    const rig = this.pool.get(key)?.pop() ?? (vehicleDebug.created++, buildRig(kind, cw, parked));
    rig.root.traverse((o) => {
      if ("castShadow" in o) o.castShadow = this.cfg.shadows;
    });
    this.root.add(rig.root);
    return rig;
  }

  private release(rig: Rig, key: string) {
    this.root.remove(rig.root);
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
    const R = this.simRadius(player.speed);
    if (t - this.lastScan > 0.35 || this.lastScan < 0) {
      this.lastScan = t;
      this.scan(t, player, R);
    }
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
    const { world, specs, parked } = this.plan;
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
        this.release(view.rig, rigKey(view.live.spec.kind, view.live.spec.colorway % 6, false));
        this.views.delete(id);
        vehicleDebug.disposed++;
      }
    }
    for (const c of cands.slice(0, this.cfg.maxActive)) {
      if (this.views.has(c.spec.id)) continue;
      const rig = this.acquire(c.spec.kind, c.spec.colorway % 6, false);
      this.views.set(c.spec.id, { rig, live: c.l, parked: null, dust: 0, phase: c.spec.seed % 100, prevHeading: c.l.heading, steer: 0 });
    }

    // Parked set dressing: the nearest ones, drawn static.
    const near = parked.filter((p) => !this.claimed.has(p.id)).map((p) => ({ p, d: Math.hypot(p.x - player.x, p.z - player.z) })).filter((c) => c.d < R).sort((a, b) => a.d - b.d).slice(0, this.cfg.maxParked);
    const want = new Set(near.map((c) => c.p.id));
    for (const [id, view] of this.views) {
      if (view.parked && !want.has(id)) {
        this.release(view.rig, rigKey(view.parked.kind, view.parked.colorway % 6, true));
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

  /** Takes a vehicle off the street: its rig goes back to the pool and the scan skips it from now on. */
  claim(id: string) {
    this.claimed.add(id);
    const view = this.views.get(id);
    if (!view) return;
    if (view.live) this.release(view.rig, rigKey(view.live.spec.kind, view.live.spec.colorway % 6, false));
    else if (view.parked) this.release(view.rig, rigKey(view.parked.kind, view.parked.colorway % 6, true));
    this.views.delete(id);
  }

  /** Positions of live moving vehicles (for the minimap, tests and audits). */
  positions(): Array<{ id: string; x: number; z: number; kind: string }> {
    const out: Array<{ id: string; x: number; z: number; kind: string }> = [];
    for (const [id, v] of this.views) if (v.live) out.push({ id, x: v.live.x, z: v.live.z, kind: v.live.spec.kind });
    return out;
  }

  dispose() {
    this.root.removeFromParent();
    this.views.clear();
    this.pool.clear();
    this.saved.clear();
  }
}
