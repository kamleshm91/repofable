import type { DistrictLayout, LotLayout } from "@/types";
import { clamp } from "@/lib/layout/random";
import type { CameraPlan } from "./camera";
import { ROOM_HEIGHT, SLAB, roomWorldCenter, type InteriorLayout, type RoomLayout } from "./interiorLayout";

/** A camera pose as it is looked at: where, how far, and from which side. Easier to tween than raw positions. */
export interface Orbit {
  target: [number, number, number];
  distance: number;
  azimuth: number;
  polar: number;
}

export const FOV_DEGREES = 45;
export const TWEEN_SECONDS = 0.9;

export function orbitToPosition(o: Orbit): [number, number, number] {
  const s = Math.sin(o.polar);
  return [o.target[0] + o.distance * s * Math.sin(o.azimuth), o.target[1] + o.distance * Math.cos(o.polar), o.target[2] + o.distance * s * Math.cos(o.azimuth)];
}

export function orbitFromCamera(position: readonly [number, number, number], target: readonly [number, number, number]): Orbit {
  const dx = position[0] - target[0];
  const dy = position[1] - target[1];
  const dz = position[2] - target[2];
  const distance = Math.hypot(dx, dy, dz) || 1;
  return { target: [target[0], target[1], target[2]], distance, azimuth: Math.atan2(dx, dz), polar: Math.acos(clamp(dy / distance, -1, 1)) };
}

/** Distance at which a circle of `radius` fits the view, for the narrower side of the screen. */
function fitDistance(radius: number, aspect: number): number {
  const half = (FOV_DEGREES * Math.PI) / 360;
  const narrow = Math.atan(Math.tan(half) * Math.min(1, aspect));
  return radius / Math.sin(narrow);
}

/** Keeps a pose inside the limits, so no target can put the camera under the ground or out of range. */
export function constrain(o: Orbit, plan: CameraPlan): Orbit {
  const polar = clamp(o.polar, 0.05, plan.maxPolarAngle);
  const tx = clamp(o.target[0], -plan.panLimit.x, plan.panLimit.x);
  const tz = clamp(o.target[2], -plan.panLimit.z, plan.panLimit.z);
  return { target: [tx, Math.max(0, o.target[1]), tz], distance: clamp(o.distance, plan.minDistance, plan.maxDistance), azimuth: o.azimuth, polar };
}

export function frameTown(plan: CameraPlan, azimuth: number): Orbit {
  const home = orbitFromCamera(plan.position, plan.target);
  return constrain({ ...home, azimuth }, plan);
}

export function frameDistrict(d: DistrictLayout, plan: CameraPlan, aspect: number, from: Orbit): Orbit {
  const radius = Math.hypot(d.width, d.length) / 2;
  const home = orbitFromCamera(plan.position, plan.target);
  return constrain({ target: [d.x, 0, d.z], distance: fitDistance(radius, aspect) * 0.8, azimuth: from.azimuth, polar: home.polar }, plan);
}

export function frameBuilding(lot: LotLayout, plan: CameraPlan, aspect: number, from: Orbit): Orbit {
  // Leave room to see the neighbours around the house.
  const radius = Math.max(lot.width, lot.length, lot.height) * 2;
  const home = orbitFromCamera(plan.position, plan.target);
  return constrain({ target: [lot.x, lot.height * 0.4, lot.z], distance: fitDistance(radius, aspect), azimuth: from.azimuth, polar: home.polar }, plan);
}

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

const TAU = Math.PI * 2;

/** Pose at progress t in [0,1]. Distance moves on a log scale, so a zoom from town to house feels even. Azimuth turns the short way. */
export function sampleOrbit(from: Orbit, to: Orbit, t: number): Orbit {
  const k = easeInOutCubic(t);
  let da = (to.azimuth - from.azimuth) % TAU;
  if (da > Math.PI) da -= TAU;
  if (da < -Math.PI) da += TAU;
  const lerp = (a: number, b: number) => a + (b - a) * k;
  return {
    target: [lerp(from.target[0], to.target[0]), lerp(from.target[1], to.target[1]), lerp(from.target[2], to.target[2])],
    distance: Math.exp(lerp(Math.log(from.distance), Math.log(to.distance))),
    azimuth: from.azimuth + da * k,
    polar: lerp(from.polar, to.polar),
  };
}

/** Inside views look from the open front, slightly to the side and nearly level, so floors read as a dollhouse. */
const INSIDE_POLAR = 1.15;
const INSIDE_AZIMUTH = 0.35;

/** The whole interior: wide enough to see every floor. */
export function frameInterior(layout: InteriorLayout, lot: Pick<LotLayout, "x" | "z">, plan: CameraPlan, aspect: number): Orbit {
  const { width, height, depth } = layout.bounds;
  const radius = Math.hypot(width, height, depth) / 2;
  return constrain({ target: [lot.x, height / 2, lot.z], distance: fitDistance(radius * 1.05, aspect), azimuth: INSIDE_AZIMUTH, polar: INSIDE_POLAR }, plan);
}

export function frameRoom(room: RoomLayout, lot: Pick<LotLayout, "x" | "z">, plan: CameraPlan, aspect: number): Orbit {
  const radius = Math.hypot(room.width, room.depth, ROOM_HEIGHT + SLAB) * 0.75;
  return constrain({ target: roomWorldCenter(room, lot), distance: fitDistance(radius, aspect), azimuth: INSIDE_AZIMUTH, polar: INSIDE_POLAR }, plan);
}
