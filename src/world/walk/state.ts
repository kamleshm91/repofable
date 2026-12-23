/** Mutable player pose shared by the scene and the minimap. A plain object, not React state: it changes every frame. */
export interface WalkState {
  x: number;
  z: number;
  /** Heading of the camera in radians. 0 looks toward -z. */
  yaw: number;
  vx: number;
  vz: number;
  /** Facing of the character model. */
  facing: number;
  running: boolean;
  /** Height above the ground and seconds into a jump (0 = on the ground). */
  y: number;
  jumpT: number;
  /** One-shot emote in progress, set by keys and interactions. */
  emote: "wave" | "sit" | "interact" | null;
  /** Speed on the ground in units per second, for animation and sound. */
  speed: number;
}

/** The layout's houses are 5 to 20 units wide (made for the orbit view), so the walker is drawn and driven at this multiple of the 1.3-unit courier model (D-029, D-031). */
export const PLAYER_SCALE = 2.4;

export const walkState: WalkState = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, facing: 0, running: false, y: 0, jumpT: 0, emote: null, speed: 0 };

/** Counters shown with ?stats=1 and read by tests through window.__walk. */
export const walkStats = { chunks: 0, instances: 0, pending: 0, planMs: 0, buildMs: 0, maxBuildMs: 0, built: 0, disposed: 0, kitLots: 0, farLots: 0, glbTris: 0, glbPending: 0 };

export function forward(yaw: number): [number, number] {
  return [-Math.sin(yaw), -Math.cos(yaw)];
}

export function right(yaw: number): [number, number] {
  return [Math.cos(yaw), -Math.sin(yaw)];
}

/** Camera-relative input to a world direction. `ix` is right/left (+1 right), `iz` is forward/back (+1 forward). */
export function inputToWorld(yaw: number, ix: number, iz: number): [number, number] {
  const [fx, fz] = forward(yaw);
  const [rx, rz] = right(yaw);
  return [fx * iz + rx * ix, fz * iz + rz * ix];
}

/** Moves `current` toward `target` by at most `maxDelta`, taking the shortest way round the circle. */
export function turnToward(current: number, target: number, maxDelta: number): number {
  let d = ((target - current + Math.PI) % (2 * Math.PI)) - Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return current + Math.max(-maxDelta, Math.min(maxDelta, d));
}

/** Whether a file is open as a book (D-109): the player then leaves the keyboard and mouse to the book, and the courier stands still. */
export const reading = { open: false };
