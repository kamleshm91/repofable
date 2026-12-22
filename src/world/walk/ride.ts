import type { RideState, VehicleKind } from "@/lib/vehicles";
import { walkState } from "./state";

/** The courier's tricycle: where it stands, whether it is being ridden, and the parcels in its basket. Plain data, written outside React's render. */
/** A vehicle the courier owns right now: the delivery trike, or anything claimed from the street. */
export interface OwnedVehicle {
  /** "courier" for the delivery trike, else the ambient vehicle's id. */
  id: string;
  kind: VehicleKind;
  colorway: number;
}
export interface StashedVehicle extends OwnedVehicle {
  x: number;
  z: number;
  heading: number;
}

export const ride = {
  on: false,
  /** The vehicle being ridden, or the one waiting at `parked`. Starts as the delivery trike. */
  cur: { id: "courier", kind: "market-trike", colorway: 0 } as OwnedVehicle,
  /** Vehicles the courier rode before and left standing where they stopped. */
  stash: [] as StashedVehicle[],
  stashVersion: 0,
  /** Bumped when `cur` changes so the layer rebuilds its rig. */
  curVersion: 0,
  /** Where the tricycle stands when parked (and the pose it was left in). */
  parked: { x: 0, z: 0, heading: 0 },
  /** Live physics state while riding. */
  state: { x: 0, z: 0, heading: 0, v: 0, steer: 0 } as RideState,
  /** Distance rolled, for wheel spin. */
  odo: 0,
  /** Why the last ride ended: "manual", "door", "water", "stairs". */
  lastDismount: null as string | null,
  /** Time (seconds) of the last bell ring, for the bell animation. */
  bell: -9,
  /** Files with a parcel waiting in the basket, delivered by walking into their door. */
  parcels: [] as string[],
  /** Bumped when parcels change so the basket redraws. */
  parcelVersion: 0,
};

/** Set by the town: where a vehicle left on a carriageway pulls over to (see `kerbPose`), or null to leave it where it stopped. */
export const kerb = { pullOver: null as null | ((x: number, z: number, heading: number, kind: VehicleKind) => { x: number; z: number; heading: number } | null) };

/** What can be ridden from where the courier stands. */
export type MountPick =
  | { from: "cur" }
  | { from: "stash"; index: number }
  | { from: "fleet"; id: string; kind: VehicleKind; colorway: number; x: number; z: number; heading: number };

/** Gets on a vehicle: the current one, one left standing earlier, or one claimed from the street (the previous one is left where it stands). */
export function mountVehicle(pick: MountPick, claim: (id: string) => void = () => undefined): void {
  if (!ride.on && pick.from !== "cur") {
    // Leave the vehicle we were with exactly where it stands.
    ride.stash.push({ ...ride.cur, x: ride.parked.x, z: ride.parked.z, heading: ride.parked.heading });
    if (pick.from === "stash") {
      const [v] = ride.stash.splice(pick.index, 1);
      ride.cur = { id: v.id, kind: v.kind, colorway: v.colorway };
      ride.parked = { x: v.x, z: v.z, heading: v.heading };
    } else {
      claim(pick.id);
      ride.cur = { id: pick.id, kind: pick.kind, colorway: pick.colorway };
      ride.parked = { x: pick.x, z: pick.z, heading: pick.heading };
    }
    ride.stash = ride.stash.slice(-8);
    ride.stashVersion++;
    ride.curVersion++;
  }
  mountTrike();
}

export function mountTrike(): void {
  ride.on = true;
  ride.state = { x: ride.parked.x, z: ride.parked.z, heading: ride.parked.heading, v: 0, steer: 0 };
  walkState.x = ride.parked.x;
  walkState.z = ride.parked.z;
  walkState.facing = ride.parked.heading;
  walkState.vx = walkState.vz = 0;
  walkState.emote = null;
}

/** Gets off: the tricycle stays where it stopped, the courier steps out on its right side. */
export function dismount(reason: string): void {
  if (!ride.on) return;
  const s = ride.state;
  ride.on = false;
  ride.lastDismount = reason;
  // Hopping off in the middle of a street, the vehicle is pulled over to the verge, so it never stands in the traffic's way (D-090).
  // A pier, a bridge or a lawn is not a street: there it stays where it stopped.
  ride.parked = kerb.pullOver?.(s.x, s.z, s.heading, ride.cur.kind) ?? { x: s.x, z: s.z, heading: s.heading };
  // Right of travel is (-cos h, sin h) in this x-z frame (forward is (sin h, cos h)).
  walkState.x = s.x - Math.cos(s.heading) * 3.2;
  walkState.z = s.z + Math.sin(s.heading) * 3.2;
  walkState.facing = s.heading;
  walkState.vx = walkState.vz = 0;
  walkState.speed = 0;
  walkState.running = false;
}

export function deliver(fileId: string): void {
  if (!ride.parcels.includes(fileId)) return;
  ride.parcels = ride.parcels.filter((f) => f !== fileId);
  ride.parcelVersion++;
}
