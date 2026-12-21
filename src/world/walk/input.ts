import { forward, right } from "./state";

export const DEADZONE = 0.18;

/** What the player wants this frame, from any device. `ix` +1 is right, `iz` +1 is forward, both within the unit circle. */
export interface Intent {
  ix: number;
  iz: number;
  run: boolean;
  jump: boolean;
}

export const NO_INTENT: Intent = { ix: 0, iz: 0, run: false, jump: false };

/** Radial dead zone that rescales so the stick still reaches full tilt. */
export function deadzone(x: number, y: number, dz = DEADZONE): [number, number] {
  const m = Math.hypot(x, y);
  if (m < dz) return [0, 0];
  const s = (Math.min(1, m) - dz) / (1 - dz) / m;
  return [x * s, y * s];
}

interface PadLike {
  axes: readonly number[];
  buttons: readonly { pressed: boolean }[];
}

/** Standard mapping: left stick moves, A jumps, a trigger or bumper runs. */
export function gamepadIntent(pad: PadLike | null | undefined): Intent {
  if (!pad) return NO_INTENT;
  const [ix, up] = deadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
  return { ix, iz: -up, run: !!(pad.buttons[7]?.pressed || pad.buttons[5]?.pressed || pad.buttons[10]?.pressed), jump: !!pad.buttons[0]?.pressed };
}

/** Right stick turns the camera; returns radians per second. */
export function gamepadLook(pad: PadLike | null | undefined): number {
  if (!pad) return 0;
  const [x] = deadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
  return -x * 2.4;
}

/** Combines several intents: movement vectors add (then clamp to the unit circle), buttons or together. */
export function mergeIntents(...list: Intent[]): Intent {
  let ix = 0;
  let iz = 0;
  let run = false;
  let jump = false;
  for (const i of list) {
    ix += i.ix;
    iz += i.iz;
    run ||= i.run;
    jump ||= i.jump;
  }
  const m = Math.hypot(ix, iz);
  if (m > 1) {
    ix /= m;
    iz /= m;
  }
  return { ix, iz, run, jump };
}

/** Intent that walks toward a clicked ground point. Returns `arrived` once within `arrive` units. */
export function steerToTarget(x: number, z: number, tx: number, tz: number, yaw: number, arrive = 0.8): { intent: Intent; arrived: boolean } {
  const dx = tx - x;
  const dz = tz - z;
  const d = Math.hypot(dx, dz);
  if (d <= arrive) return { intent: NO_INTENT, arrived: true };
  const [fx, fz] = forward(yaw);
  const [rx, rz] = right(yaw);
  return { intent: { ix: (dx * rx + dz * rz) / d, iz: (dx * fx + dz * fz) / d, run: d > 40, jump: false }, arrived: false };
}

/** Shared state for the touch joystick and the click target, written by UI and read by the player. */
export const touchInput = { x: 0, y: 0, jump: false, run: false };
export const clickTarget: { x: number | null; z: number | null } = { x: null, z: null };
