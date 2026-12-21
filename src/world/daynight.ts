import { mixHex } from "./districtColors";
import { PALETTE } from "./palette";

/** 0 = full day, 1 = full night. Written once a frame by the DayNight component; everything that changes with the hour reads it. */
export const hour = { night: 0, version: 0, look: null as unknown as Look };

export interface Look {
  skyTop: string;
  skyHorizon: string;
  fog: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sun: string;
  sunIntensity: number;
  /** How strongly windows glow (emissive intensity). */
  windowGlow: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Colors and light levels for a point between day (0) and night (1). */
export function lookAt(night: number): Look {
  const k = Math.min(1, Math.max(0, night));
  return {
    skyTop: mixHex(PALETTE.skyDay.top, PALETTE.skyNight.top, k),
    skyHorizon: mixHex(PALETTE.skyDay.horizon, PALETTE.skyNight.horizon, k),
    fog: mixHex(PALETTE.skyDay.horizon, PALETTE.skyNight.horizon, k),
    hemiSky: mixHex(PALETTE.skyDay.top, "#7C8CD8", k),
    hemiGround: mixHex(PALETTE.grass[0], "#3E5A7A", k),
    hemiIntensity: lerp(1.5, 1.35, k),
    sun: mixHex(PALETTE.sun, "#9DB4FF", k),
    sunIntensity: lerp(2.4, 1.0, k),
    windowGlow: lerp(0, 1.6, k),
  };
}

/** Eases `current` toward `target` (0 or 1) over about a second and a half, independent of the frame rate. */
export function stepNight(current: number, target: 0 | 1, dt: number): number {
  const next = current + (target - current) * (1 - Math.exp(-dt * 2.5));
  return Math.abs(next - target) < 0.002 ? target : next;
}

hour.look = lookAt(0);
