import { clamp } from "@/lib/layout/random";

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

const START_POLAR = 0.95; // about 54 degrees from straight down
const START_AZIMUTH = 0.45;
export const MIN_DISTANCE = 12;
const MAX_POLAR = Math.PI / 2 - 0.12;

/** Frames the whole town at the start, and sets limits that scale with the town's size. */
export function planCamera(bounds: { width: number; depth: number }): CameraPlan {
  const size = Math.max(bounds.width, bounds.depth);
  const maxDistance = Math.max(120, size * 1.6);
  const distance = clamp(size * 0.9, 60, maxDistance);
  return {
    position: [
      distance * Math.sin(START_POLAR) * Math.sin(START_AZIMUTH),
      distance * Math.cos(START_POLAR),
      distance * Math.sin(START_POLAR) * Math.cos(START_AZIMUTH),
    ],
    target: [0, 0, 0],
    minDistance: MIN_DISTANCE,
    maxDistance,
    maxPolarAngle: MAX_POLAR,
    near: 1,
    far: maxDistance * 4,
    panLimit: { x: bounds.width / 2, z: bounds.depth / 2 },
  };
}

/** Keeps a pan target inside the town. */
export function clampPan(target: { x: number; z: number }, limit: { x: number; z: number }): { x: number; z: number } {
  return { x: clamp(target.x, -limit.x, limit.x), z: clamp(target.z, -limit.z, limit.z) };
}
