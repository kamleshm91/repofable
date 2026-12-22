/*
 * The colour script (D-060): one pure function from the hour (0 to 24) to everything that changes with the light.
 * Golden hour is the default look. Shadows are never black: a sky and ground bounce (the hemisphere light) and the image-based light fill them,
 * teal at golden hour and violet at blue hour. Districts get their own accent colour and light temperature.
 */

export interface Look {
  hour: number;
  /** Unit vector towards the key light (sun by day, moon by night). */
  sunDir: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  skyTop: string;
  skyHorizon: string;
  fog: string;
  fogDensity: number;
  exposure: number;
  envIntensity: number;
  /** 0 to 1: street lamps and lanterns on. */
  lamps: number;
  /** 0 to 1: share of windows that are lit (each window has its own switch-on hour). */
  windows: number;
  grade: { shadow: string; highlight: string; saturation: number; contrast: number; shadowAmount: number; highlightAmount: number };
  bloom: number;
  /** Clouds: brightness tint of the lit side. */
  cloud: string;
}

type Key = Omit<Look, "sunDir" | "hour"> & { at: number };

const night: Omit<Key, "at"> = {
  sunColor: "#8fa8ff", sunIntensity: 0.55, hemiSky: "#5b72c8", hemiGround: "#3a3158", hemiIntensity: 1.1,
  skyTop: "#0a1230", skyHorizon: "#1f2d5c", fog: "#18234a", fogDensity: 0.0009, exposure: 1.0, envIntensity: 0.55,
  lamps: 1, windows: 0.8, grade: { shadow: "#4a5fc0", highlight: "#ffd9a0", saturation: 1.05, contrast: 1.08, shadowAmount: 0.25, highlightAmount: 0.2 }, bloom: 0.9, cloud: "#42528f",
};

const KEYS: Key[] = [
  { at: 0, ...night },
  { at: 5, ...night, skyTop: "#18204a", skyHorizon: "#3b3f7a" },
  {
    at: 6.4, sunColor: "#ffa66a", sunIntensity: 1.6, hemiSky: "#8aa0d8", hemiGround: "#b07a6a", hemiIntensity: 1.0, skyTop: "#4a62a8", skyHorizon: "#ffb48a", fog: "#f0b8a0", fogDensity: 0.0008, exposure: 1.0, envIntensity: 0.7,
    lamps: 0.4, windows: 0.3, grade: { shadow: "#5a78d0", highlight: "#ffc890", saturation: 1.15, contrast: 1.05, shadowAmount: 0.2, highlightAmount: 0.22 }, bloom: 0.6, cloud: "#ffc29a",
  },
  {
    at: 9, sunColor: "#fff0d2", sunIntensity: 3.0, hemiSky: "#9cc8f0", hemiGround: "#b9a27a", hemiIntensity: 1.15, skyTop: "#3f86d6", skyHorizon: "#cfe6f5", fog: "#cfe3f0", fogDensity: 0.0006, exposure: 1.0, envIntensity: 0.85,
    lamps: 0, windows: 0, grade: { shadow: "#5f8fe0", highlight: "#fff0cc", saturation: 1.12, contrast: 1.04, shadowAmount: 0.12, highlightAmount: 0.1 }, bloom: 0.3, cloud: "#ffffff",
  },
  {
    at: 13, sunColor: "#fff6e6", sunIntensity: 3.4, hemiSky: "#a6d0f5", hemiGround: "#bfa880", hemiIntensity: 1.2, skyTop: "#3a82d8", skyHorizon: "#d4e8f6", fog: "#d4e6f2", fogDensity: 0.0005, exposure: 1.0, envIntensity: 0.9,
    lamps: 0, windows: 0, grade: { shadow: "#6a95e0", highlight: "#fff4d8", saturation: 1.1, contrast: 1.04, shadowAmount: 0.1, highlightAmount: 0.08 }, bloom: 0.3, cloud: "#ffffff",
  },
  {
    at: 16.5, sunColor: "#ffd29a", sunIntensity: 3.1, hemiSky: "#86bcd6", hemiGround: "#d09a62", hemiIntensity: 1.25, skyTop: "#4f86c8", skyHorizon: "#ffd2a0", fog: "#f6d4b0", fogDensity: 0.0007, exposure: 1.0, envIntensity: 0.95,
    lamps: 0, windows: 0.05, grade: { shadow: "#4c93a8", highlight: "#ffc27a", saturation: 1.18, contrast: 1.06, shadowAmount: 0.22, highlightAmount: 0.2 }, bloom: 0.45, cloud: "#ffe2bc",
  },
  {
    at: 17.6, sunColor: "#ffae60", sunIntensity: 2.7, hemiSky: "#7fb0cc", hemiGround: "#d08a56", hemiIntensity: 1.3, skyTop: "#5a80c0", skyHorizon: "#ffbe82", fog: "#f7c79a", fogDensity: 0.0008, exposure: 1.0, envIntensity: 1.0,
    lamps: 0.1, windows: 0.2, grade: { shadow: "#4d8fa6", highlight: "#ffb468", saturation: 1.22, contrast: 1.07, shadowAmount: 0.26, highlightAmount: 0.24 }, bloom: 0.55, cloud: "#ffcf9e",
  },
  {
    at: 19, sunColor: "#ff8a4a", sunIntensity: 1.5, hemiSky: "#8a84c8", hemiGround: "#a8604a", hemiIntensity: 1.2, skyTop: "#454f96", skyHorizon: "#ff9468", fog: "#d9917a", fogDensity: 0.0009, exposure: 1.0, envIntensity: 0.8,
    lamps: 0.55, windows: 0.55, grade: { shadow: "#6a5fc0", highlight: "#ff9a62", saturation: 1.2, contrast: 1.08, shadowAmount: 0.3, highlightAmount: 0.26 }, bloom: 0.75, cloud: "#ff9d78",
  },
  {
    at: 20.2, sunColor: "#8da6ff", sunIntensity: 0.8, hemiSky: "#6f83d0", hemiGround: "#54406a", hemiIntensity: 1.2, skyTop: "#243272", skyHorizon: "#7081c4", fog: "#4a5694", fogDensity: 0.001, exposure: 1.0, envIntensity: 0.65,
    lamps: 0.95, windows: 0.75, grade: { shadow: "#5565c8", highlight: "#ffbe80", saturation: 1.12, contrast: 1.08, shadowAmount: 0.3, highlightAmount: 0.24 }, bloom: 0.85, cloud: "#7a86c8",
  },
  { at: 22, ...night },
  { at: 24, ...night },
];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const toHex = (c: number[]) => `#${c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")).join("")}`;
export const mixColor = (a: string, b: string, t: number): string => {
  const A = hex(a);
  const B = hex(b);
  return toHex([0, 1, 2].map((i) => A[i] + (B[i] - A[i]) * t));
};
const num = (a: number, b: number, t: number) => a + (b - a) * t;

/** Sun path: rises in the east (+x), sets in the west (-x), crosses a little to the south of the zenith. z is south (toward the sea). */
export function sunDirection(hour: number): [number, number, number] {
  const day = hour >= 6 && hour <= 20.2;
  let elev: number;
  let az: number;
  if (day) {
    const t = (hour - 6) / 14.2; // 0 at sunrise, 1 at the last light
    elev = 0.06 + 0.88 * Math.sin(Math.PI * t) ** 2.2; // radians: 3 degrees at the horizon up to about 54 (long low evening light)
    az = Math.PI * (0.05 + 0.9 * t); // 0 = east, pi = west, through the south
  } else {
    // the moon: high in the south-west all night, a fixed soft key
    elev = 0.9;
    az = Math.PI * 0.75;
  }
  // sun azimuth measured from +x towards +z (south)
  const ce = Math.cos(elev);
  return [Math.cos(az) * ce, Math.sin(elev), Math.sin(az) * ce];
}

export function lookAtHour(hourIn: number): Look {
  const hour = ((hourIn % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && hour >= KEYS[i + 1].at) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const t = smooth(clamp((hour - a.at) / (b.at - a.at)));
  const c = (k: "sunColor" | "hemiSky" | "hemiGround" | "skyTop" | "skyHorizon" | "fog" | "cloud") => mixColor(a[k], b[k], t);
  const n = (k: "sunIntensity" | "hemiIntensity" | "fogDensity" | "exposure" | "envIntensity" | "lamps" | "windows" | "bloom") => num(a[k], b[k], t);
  return {
    hour,
    sunDir: sunDirection(hour),
    sunColor: c("sunColor"),
    sunIntensity: n("sunIntensity"),
    hemiSky: c("hemiSky"),
    hemiGround: c("hemiGround"),
    hemiIntensity: n("hemiIntensity"),
    skyTop: c("skyTop"),
    skyHorizon: c("skyHorizon"),
    fog: c("fog"),
    fogDensity: n("fogDensity"),
    exposure: n("exposure"),
    envIntensity: n("envIntensity"),
    lamps: n("lamps"),
    windows: n("windows"),
    grade: {
      shadow: mixColor(a.grade.shadow, b.grade.shadow, t),
      highlight: mixColor(a.grade.highlight, b.grade.highlight, t),
      saturation: num(a.grade.saturation, b.grade.saturation, t),
      contrast: num(a.grade.contrast, b.grade.contrast, t),
      shadowAmount: num(a.grade.shadowAmount, b.grade.shadowAmount, t),
      highlightAmount: num(a.grade.highlightAmount, b.grade.highlightAmount, t),
    },
    bloom: n("bloom"),
    cloud: c("cloud"),
  };
}

export const GOLDEN_HOUR = 17.4;

const lum = (h: string) => {
  const [r, g, b] = hex(h).map((v) => (v / 255) ** 2.2);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/**
 * Share of the light on a surface turned away from the key light that still comes from the fill (hemisphere bounce): a proxy for
 * "shadows are never black". Hemisphere light gives each surface about its sky/ground mix; the key gives sun * cos(angle) on a lit face at 45 degrees to it.
 */
export function shadowFill(look: Look): number {
  const fill = look.hemiIntensity * (lum(look.hemiSky) * 0.5 + lum(look.hemiGround) * 0.5) + look.envIntensity * 0.25 * lum(look.skyHorizon);
  const key = look.sunIntensity * lum(look.sunColor) * Math.SQRT1_2;
  return fill / (fill + key);
}

/** Each district's accent colour and light temperature (kelvin-ish tint multiplied into lamps and window glow). */
export const DISTRICT_LOOKS = [
  { name: "plaza", accent: "#e8b43c", lamp: "#ffd27a" },
  { name: "market", accent: "#d63a8c", lamp: "#ffb0c8", alt: "#2fb4b0" },
  { name: "workshops", accent: "#e8672a", lamp: "#ffa14a" },
  { name: "harbor", accent: "#2aa7b4", lamp: "#b6e6ff" },
  { name: "gardens", accent: "#58a84a", lamp: "#e9f5a8" },
] as const;
