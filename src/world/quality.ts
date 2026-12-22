import type { WorldState } from "@/types";

export type Quality = WorldState["quality"];

export const QUALITIES: readonly Quality[] = ["high", "medium", "low"];

/** What each tier turns on (docs/art-direction.md section 12). */
export interface QualitySettings {
  shadows: boolean;
  shadowMapSize: number;
  /** Ambient occlusion (N8AO). */
  ao: boolean;
  bloom: boolean;
  /** Pixel ratio range for the canvas. */
  dpr: [number, number];
  /** Windows and doors on buildings near the camera. */
  nearDetail: boolean;
  /** Most trees, hedges, fences, lamps and stalls in the town. */
  decor: number;
  /** Walking animals, smoking chimneys and drifting clouds (art-direction section 12). */
  animals: number;
  smoke: number;
  /** Most townspeople strolling the streets (the town's own population scales with its file count, up to this). */
  villagers: number;
  clouds: number;
  /** Most moving vehicles and most parked ones drawn at once (set dressing is always planned, only the nearest are drawn). */
  vehicles: number;
  parkedVehicles: number;
  /** Scale on the streaming ring distances (1 = 48, 96 and 160 units): a weaker tier draws less of the town. */
  rings: number;
  /** Most import links drawn when "show all dependencies" is on. */
  dependencyEdges: number;
}

export const QUALITY_SETTINGS: Record<Quality, QualitySettings> = {
  high: { shadows: true, shadowMapSize: 2048, ao: true, bloom: true, dpr: [1, 2], nearDetail: true, decor: 6000, animals: 36, smoke: 200, villagers: 70, clouds: 14, vehicles: 16, parkedVehicles: 32, rings: 1, dependencyEdges: 4000 },
  medium: { shadows: true, shadowMapSize: 1024, ao: false, bloom: true, dpr: [1, 1.5], nearDetail: true, decor: 3000, animals: 20, smoke: 100, villagers: 40, clouds: 8, vehicles: 9, parkedVehicles: 16, rings: 0.8, dependencyEdges: 2000 },
  low: { shadows: false, shadowMapSize: 512, ao: false, bloom: false, dpr: [1, 1], nearDetail: false, decor: 800, animals: 0, smoke: 0, villagers: 14, clouds: 4, vehicles: 5, parkedVehicles: 8, rings: 0.6, dependencyEdges: 600 },
};

export function isQuality(value: string | null | undefined): value is Quality {
  return value === "high" || value === "medium" || value === "low";
}

/** Start phones, tablets and small laptops on `medium`; the governor lowers it further if the frame rate asks for it. */
export function pickInitialQuality(env: { width: number; touch: boolean; cores: number }): Quality {
  if (env.touch || env.width < 768 || env.cores <= 4) return "medium";
  return "high";
}

export function lowerQuality(q: Quality): Quality {
  return q === "high" ? "medium" : "low";
}

export const FPS_FLOOR = 30;
/** Windows of slow frames in a row before the tier drops. One slow window is usually a hiccup (a tab switch, a big load). */
export const STRIKES_TO_DOWNGRADE = 2;

export interface GovernorState {
  strikes: number;
}

/** One measurement window in, the tier and strike count out. Never raises quality: flip-flopping would be worse than staying low. */
export function judgeWindow(current: Quality, fps: number, state: GovernorState): { quality: Quality; state: GovernorState } {
  if (current === "low" || fps >= FPS_FLOOR) return { quality: current, state: { strikes: 0 } };
  const strikes = state.strikes + 1;
  if (strikes >= STRIKES_TO_DOWNGRADE) return { quality: lowerQuality(current), state: { strikes: 0 } };
  return { quality: current, state: { strikes } };
}
