/** Third-person camera rig: pitch is the camera's elevation angle above the point it looks at, as in a normal action game. */
export const PITCH_DEFAULT = 0.39;
export const PITCH_MIN = -0.2;
export const PITCH_MAX = 1.25;
/** Pixels of mouse movement to radians. */
export const MOUSE_SENS = 0.0035;
export const ZOOM_MIN = 0.45;
export const ZOOM_MAX = 1.9;

export const clampPitch = (p: number): number => Math.max(PITCH_MIN, Math.min(PITCH_MAX, p));
export const clampZoom = (z: number): number => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));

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
