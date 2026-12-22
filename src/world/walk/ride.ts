import type { RideState } from "@/lib/vehicles";
import { walkState } from "./state";

/** The courier's tricycle: where it stands, whether it is being ridden, and the parcels in its basket. Plain data, written outside React's render. */
export const ride = {
  on: false,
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
  ride.parked = { x: s.x, z: s.z, heading: s.heading };
  // Right of travel is (cos h, -sin h) in this x-z frame.
  walkState.x = s.x + Math.cos(s.heading) * 3.2;
  walkState.z = s.z - Math.sin(s.heading) * 3.2;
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
