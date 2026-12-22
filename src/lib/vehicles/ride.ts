import { UNITS_PER_M } from "./types";

/** The courier's delivery tricycle: top speeds from the brief (6 m/s, 9 m/s with a push), in world units. */
export const TRIKE = {
  cruise: 6 * UNITS_PER_M,
  boost: 9 * UNITS_PER_M,
  reverse: 1.5 * UNITS_PER_M,
  wheelbase: 2.6,
  accel: 10,
  brake: 22,
  /** Rolling drag per second when no key is held. */
  drag: 1.2,
  /** Radius of the circle used for collision (the tricycle is about 4.6 long and 2.6 wide). */
  radius: 1.7,
} as const;

export interface RideState {
  x: number;
  z: number;
  /** Direction of travel: forward is (sin h, cos h). */
  heading: number;
  v: number;
  /** Front wheel angle in radians, positive turns right. */
  steer: number;
}

export interface RideInput {
  /** +1 pedals forward, -1 brakes then reverses. */
  throttle: number;
  /** +1 right, -1 left. */
  turn: number;
  boost: boolean;
}

/** Largest steering angle at a speed: tight when slow, shallow when fast, so fast turns are wide arcs. */
export function maxSteer(v: number): number {
  return 0.62 / (1 + Math.abs(v) / 9);
}

/**
 * One step of a kinematic tricycle: speed follows the throttle, the front wheel eases toward the stick, and the heading turns by
 * v / wheelbase * tan(steer), so the path is a true arc. Collision is handled by the caller (it moves x, z, and calls `bump`).
 */
export function stepRide(s: RideState, input: RideInput, dt: number): RideState {
  const top = input.boost ? TRIKE.boost : TRIKE.cruise;
  let v = s.v;
  if (input.throttle > 0) {
    v += (v < 0 ? TRIKE.brake : TRIKE.accel) * input.throttle * dt;
    v = Math.min(v, top);
  } else if (input.throttle < 0) {
    v -= (v > 0 ? TRIKE.brake : TRIKE.accel * 0.5) * -input.throttle * dt;
    v = Math.max(v, -TRIKE.reverse);
  } else {
    v -= Math.sign(v) * Math.min(Math.abs(v), TRIKE.drag * Math.max(1, Math.abs(v) * 0.15) * dt * 4);
  }
  // Over the cruise speed without the boost key: ease back down.
  if (!input.boost && v > TRIKE.cruise) v = Math.max(TRIKE.cruise, v - TRIKE.brake * 0.5 * dt);
  const want = input.turn * maxSteer(v);
  const steer = s.steer + (want - s.steer) * Math.min(1, 9 * dt);
  const heading = s.heading + (v / TRIKE.wheelbase) * Math.tan(steer) * dt;
  // Advance along the mean heading of the step (exact enough at 60 Hz, and a clean arc).
  const mid = (s.heading + heading) / 2;
  return { x: s.x + Math.sin(mid) * v * dt, z: s.z + Math.cos(mid) * v * dt, heading, v, steer };
}

export interface DismountContext {
  /** A door the rider is heading for, within reach. */
  nearDoor: boolean;
  /** True when the ground 5 units ahead is off the island (a water edge). */
  waterAhead: boolean;
  /** True when the ground ahead is stairs or steeper than 12 percent. */
  stairsAhead: boolean;
}

/** Why the rider must get off now, or null. Doors, stairs and water edges all stop the ride. */
export function autoDismount(ctx: DismountContext): "door" | "water" | "stairs" | null {
  if (ctx.waterAhead) return "water";
  if (ctx.stairsAhead) return "stairs";
  if (ctx.nearDoor) return "door";
  return null;
}
