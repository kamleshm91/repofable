/**
 * The walk camera (D-104): third person over the courier's shoulder, first person from their eyes, or aerial.
 * Third person: pitch is the camera's elevation angle above the point it looks at, as in a normal action game.
 * Distances are in courier scales (multiply by PLAYER_SCALE); the courier is about 1.3 of them tall.
 */
export const PITCH_DEFAULT = 0.22;
export const PITCH_MIN = -0.2;
export const PITCH_MAX = 1.25;
/** Pixels of mouse movement to radians. */
export const MOUSE_SENS = 0.0035;
/** Wheel zoom of the third-person distance. Past ZOOM_MIN, scrolling in goes to first person. */
export const ZOOM_MIN = 0.6;
export const ZOOM_MAX = 3;

/** Third person: about two and a half courier heights behind, a little over the right shoulder, like an action game. */
export const TPV_DIST = 3.4;
export const TPV_RUN_DIST = 4;
/** Riding: further back, so the whole trike and the street ahead are in view. */
export const TPV_RIDE_DIST = 5;
export const SHOULDER = 0.42;
/** Height the third-person camera looks at: the courier's shoulders. */
export const FOCUS_HEIGHT = 1.12;
/** First person: the courier's eye height, and a little ahead of the face so the head is never in view. */
export const EYE_HEIGHT = 1.08;
export const EYE_AHEAD = 0.22;
/** First-person look up and down (radians, + is up). */
export const LOOK_MIN = -1.3;
export const LOOK_MAX = 1.3;
export const FOV_THIRD = 55;
export const FOV_FIRST = 72;
export const FOV_AERIAL = 50;

export type CameraView = "third" | "first";

export const clampPitch = (p: number): number => Math.max(PITCH_MIN, Math.min(PITCH_MAX, p));
export const clampZoom = (z: number): number => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
export const clampLook = (l: number): number => Math.max(LOOK_MIN, Math.min(LOOK_MAX, l));

/** V cycles third person, first person, aerial, and back to third person. Indoors there is no aerial view. */
export function nextView(view: CameraView, aerial: boolean, inside: boolean): { view: CameraView; aerial: boolean } {
  if (aerial) return { view: "third", aerial: false };
  if (view === "third") return { view: "first", aerial: false };
  return inside ? { view: "third", aerial: false } : { view: "third", aerial: true };
}

/**
 * The mouse wheel: in third person it zooms, and scrolling in past the closest distance goes to first person; in first person
 * scrolling out comes back to the closest third-person distance.
 */
export function wheelView(view: CameraView, zoom: number, deltaY: number): { view: CameraView; zoom: number } {
  if (view === "first") return deltaY > 0 ? { view: "third", zoom: ZOOM_MIN } : { view, zoom };
  if (deltaY < 0 && zoom <= ZOOM_MIN + 1e-6) return { view: "first", zoom };
  return { view, zoom: clampZoom(zoom * Math.exp(deltaY * 0.001)) };
}

/**
 * Heights for the camera and its look-at point. `back` is the horizontal distance behind the focus, `focusY` the focus height.
 * The camera never goes below `floorY`; once pitch dips under about 0.15 the look-at point rises so the view tips up to the sky.
 */
export function rigHeights(pitch: number, back: number, focusY: number, floorY: number, scale: number): { camY: number; lookY: number } {
  const p = clampPitch(pitch);
  const camY = Math.max(floorY, focusY + back * Math.tan(p));
  const lookY = focusY + Math.max(0, 0.15 - p) * 22 * scale;
  return { camY, lookY };
}

/** First-person eye and the point it looks at, for a heading `yaw` (0 looks toward -z) and a look angle (+ up). */
export function eyeRig(x: number, z: number, y: number, yaw: number, look: number, scale: number, bob = 0): { eye: [number, number, number]; target: [number, number, number] } {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const ey = y + (EYE_HEIGHT + bob) * scale;
  const ex = x + fx * EYE_AHEAD * scale;
  const ez = z + fz * EYE_AHEAD * scale;
  const l = clampLook(look);
  const c = Math.cos(l);
  return { eye: [ex, ey, ez], target: [ex + fx * c * 10, ey + Math.sin(l) * 10, ez + fz * c * 10] };
}
