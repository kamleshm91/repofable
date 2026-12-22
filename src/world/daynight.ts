import { mixHex } from "./districtColors";
import { LOOKDEV } from "./lookdev";
import { PALETTE } from "./palette";

const L = LOOKDEV.light;
const G = LOOKDEV.post.grade;

/** 0 = full day, 1 = full night. Written once a frame by the DayNight component; everything that changes with the hour reads it. */
export const hour = {
  night: 0,
  version: 0,
  look: null as unknown as Look,
  /** Clock hour 0 to 24 while the automatic day cycle runs; only meaningful when `cycle` is true. */
  tod: 10,
  cycle: false,
  /** Direction towards the key light (sun by day, moon by night), not normalised. Moves with the clock in cycle mode. */
  sun: [0.5, 0.9, 0.35] as [number, number, number],
};

/** Real seconds for one full 24-hour day when the cycle runs. */
export const DAY_SECONDS = 360;
export const START_HOUR = 9.5;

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
  /** Colour grade for the post-processing pass (walk mode). */
  grade: Grade;
  /** Cloud body colour: white by day, peach at dusk and dawn, slate blue at night. */
  cloud: string;
}

/** A split-tone grade: shadows lean towards one colour, highlights towards another, plus saturation and contrast. Amounts are 0 to 1. */
export interface Grade {
  shadow: string;
  shadowAmount: number;
  highlight: string;
  highlightAmount: number;
  saturation: number;
  contrast: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Colors and light levels for a point between day (0) and night (1). */
export function lookAt(night: number): Look {
  const k = Math.min(1, Math.max(0, night));
  // Twilight: strongest half way between day and night, zero at both ends, so the existing day and night looks are unchanged.
  const warm = 4 * k * (1 - k);
  const horizon = mixHex(mixHex(PALETTE.skyDay.horizon, PALETTE.skyNight.horizon, k), L.duskHorizon, warm * 0.65);
  return {
    skyTop: mixHex(mixHex(PALETTE.skyDay.top, PALETTE.skyNight.top, k), L.duskSkyTop, warm * 0.35),
    skyHorizon: horizon,
    fog: horizon,
    hemiSky: mixHex(PALETTE.skyDay.top, L.nightSky, k),
    hemiGround: mixHex(PALETTE.grass[0], L.nightGround, k),
    hemiIntensity: lerp(L.hemiIntensity.day, L.hemiIntensity.night, k),
    grade: gradeAt(k, warm),
    cloud: mixHex(mixHex("#ffffff", L.nightCloud, k), L.duskCloud, warm * 0.7),
    sun: mixHex(mixHex(PALETTE.sun, L.nightSun, k), L.duskSun, warm * 0.75),
    sunIntensity: lerp(L.sunIntensity.day, L.sunIntensity.night, k),
    windowGlow: lerp(0, L.windowGlowNight, k),
  };
}

/** Eases `current` toward `target` (0 or 1) over about a second and a half, independent of the frame rate. */
export function stepNight(current: number, target: 0 | 1, dt: number): number {
  const next = current + (target - current) * (1 - Math.exp(-dt * 2.5));
  return Math.abs(next - target) < 0.002 ? target : next;
}

hour.look = lookAt(0);


/** The look of the day: cool shadows and warm light, richer colour; at dusk a gold and violet split; at night cool, quiet and a little muted. */
export function gradeAt(night: number, warm: number): Grade {
  const k = Math.min(1, Math.max(0, night));
  const w = Math.min(1, Math.max(0, warm));
  return {
    shadow: mixHex(mixHex(G.shadowDay, G.shadowNight, k), G.shadowDusk, w * 0.8),
    shadowAmount: lerp(0.14, 0.3, k) + w * 0.04,
    highlight: mixHex(mixHex(G.highlightDay, G.highlightNight, k), G.highlightDusk, w * 0.85),
    highlightAmount: lerp(0.14, 0.1, k) + w * 0.12,
    saturation: lerp(1.05, 0.86, k) + w * 0.05,
    contrast: lerp(1.06, 1.03, k),
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Darkness (0 day, 1 night) at a clock hour: dusk fades in from 17:00 to 19:30, dawn out from 5:00 to 7:00. */
export function nightAt(tod: number): number {
  const h = ((tod % 24) + 24) % 24;
  return h < 12 ? 1 - smooth(5, 7, h) : smooth(17, 19.5, h);
}

const MOON: [number, number, number] = [-0.45, 0.8, 0.3];

/** Where the sun really is: east at 6:00, overhead at noon, west at 18:00; below the horizon (y < 0) at night. */
export function sunPathAt(tod: number): [number, number, number] {
  const a = ((tod - 6) / 12) * Math.PI;
  return [Math.cos(a), Math.sin(a), 0.35];
}

/** Direction of the key light: the sun on its path, eased to a fixed high moon as night falls, never below a low floor (so shadows stay finite). */
export function lightDirAt(tod: number, night: number): [number, number, number] {
  const sun = sunPathAt(tod);
  const y0 = Math.max(0.2, sun[1]);
  const k = Math.min(1, Math.max(0, night));
  const v: [number, number, number] = [lerp(sun[0], MOON[0], k), lerp(y0, MOON[1], k), lerp(sun[2], MOON[2], k)];
  const len = Math.hypot(...v) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

/** How strongly the sun's rays shine: none below the horizon or at night, full once it is well up. */
export function rayStrength(tod: number, night: number): number {
  return (1 - Math.min(1, Math.max(0, night))) * smooth(0.02, 0.3, sunPathAt(tod)[1]);
}
