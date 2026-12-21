import { clamp } from "@/lib/layout/random";
import type { LayoutModel } from "@/types";

export interface CameraPlan {
  position: [number, number, number];
  target: [number, number, number];
  minDistance: number;
  maxDistance: number;
  /** Largest polar angle (from straight up), kept below the horizon so the camera cannot go under the ground. */
  maxPolarAngle: number;
  near: number;
  far: number;
  /** The camera target may not leave this half-extent around the origin. */
  panLimit: { x: number; z: number };
}

/** Narrow lens: the isometric-feeling look of the reference. Keep in step with the Canvas camera. */
export const FOV_DEGREES = 25;
/** The town view is locked to this angle from straight up (50 degrees). Interiors and flights may leave it. */
export const TOWN_POLAR = (50 * Math.PI) / 180;
const START_AZIMUTH = 0.45;
export const MIN_DISTANCE = 12;
const MAX_POLAR = Math.PI / 2 - 0.12;

/** Distance at which a circle of `radius` just fits the vertical field of view. */
export function distanceToFit(radius: number): number {
  return radius / Math.sin((FOV_DEGREES * Math.PI) / 360);
}

/** The part of the town the camera opens on. */
export interface HomeFocus {
  x: number;
  z: number;
  radius: number;
}

const holds = (d: { x: number; z: number; width: number; length: number }, p: { x: number; z: number }) =>
  Math.abs(p.x - d.x) <= d.width / 2 && Math.abs(p.z - d.z) <= d.length / 2;

/**
 * The main district: the top-level folder that holds the town hall (the entry point, drawn as the tall tower), so
 * the landmark is in the first view. With no entry point it is the top-level folder with the most buildings (ties go
 * to the first path). Falls back to the whole town when there are no sub-folders.
 */
export function mainDistrict(layout: Pick<LayoutModel, "bounds" | "districts" | "lots"> & { landmarks?: LayoutModel["landmarks"] }): HomeFocus {
  const whole = { x: 0, z: 0, radius: Math.hypot(layout.bounds.width, layout.bounds.depth) / 2 };
  const tops = layout.districts.filter((d) => d.level === 1);
  if (tops.length === 0) return whole;
  const hall = layout.landmarks?.find((l) => l.kind === "town_hall");
  const withHall = hall && tops.find((d) => holds(d, hall));
  if (withHall && hall) {
    // Aim most of the way from the district's middle to the tower, so the landmark is well inside the first view.
    const k = 0.65;
    return { x: withHall.x + (hall.x - withHall.x) * k, z: withHall.z + (hall.z - withHall.z) * k, radius: Math.hypot(withHall.width, withHall.length) / 2 };
  }
  let best = tops[0];
  let bestCount = -1;
  for (const d of [...tops].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    const count = layout.lots.reduce((n, l) => n + (holds(d, l) ? 1 : 0), 0);
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return { x: best.x, z: best.z, radius: Math.hypot(best.width, best.length) / 2 };
}

/** Frames `home` (default: the whole town) at the start, and sets limits that scale with the town's size. */
export function planCamera(bounds: { width: number; depth: number }, home?: HomeFocus): CameraPlan {
  const size = Math.max(bounds.width, bounds.depth);
  // Far enough to see the whole town from the fixed angle, and no closer than a house.
  const maxDistance = Math.max(160, distanceToFit(Math.hypot(bounds.width, bounds.depth) / 2) * 1.1);
  const focus = home ?? { x: 0, z: 0, radius: size * 0.5 };
  const distance = clamp(distanceToFit(focus.radius) * 0.95, 60, maxDistance);
  return {
    position: [
      focus.x + distance * Math.sin(TOWN_POLAR) * Math.sin(START_AZIMUTH),
      distance * Math.cos(TOWN_POLAR),
      focus.z + distance * Math.sin(TOWN_POLAR) * Math.cos(START_AZIMUTH),
    ],
    target: [focus.x, 0, focus.z],
    minDistance: MIN_DISTANCE,
    maxDistance,
    maxPolarAngle: MAX_POLAR,
    near: 4, // the closest view is 12 units from its target, and a larger near plane keeps flat layers from z-fighting
    far: maxDistance * 4,
    panLimit: { x: bounds.width / 2, z: bounds.depth / 2 },
  };
}

/** Keeps a pan target inside the town. */
export function clampPan(target: { x: number; z: number }, limit: { x: number; z: number }): { x: number; z: number } {
  return { x: clamp(target.x, -limit.x, limit.x), z: clamp(target.z, -limit.z, limit.z) };
}
