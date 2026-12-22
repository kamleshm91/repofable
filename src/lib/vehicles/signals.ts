/**
 * Traffic-light timing (D-089), shared by the lights that are drawn and the vehicles that obey them, so what you see is what they do.
 * Two signal groups take turns: green, amber, then a moment of red both ways before the other group goes.
 *
 *   group 0   green 0-9 s, amber 9-11.5 s, red 11.5-26 s
 *   group 1   red 0-13 s, green 13-22 s, amber 22-24.5 s, red 24.5-26 s
 */
export type Light = "green" | "amber" | "red";

export const SIGNAL_GREEN = 9;
export const SIGNAL_AMBER = 2.5;
export const SIGNAL_CLEAR = 1.5;
export const SIGNAL_CYCLE = 2 * (SIGNAL_GREEN + SIGNAL_AMBER + SIGNAL_CLEAR);

export function signalLight(group: 0 | 1, t: number): Light {
  const half = SIGNAL_CYCLE / 2;
  const p = (((t - group * half) % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
  return p < SIGNAL_GREEN ? "green" : p < SIGNAL_GREEN + SIGNAL_AMBER ? "amber" : "red";
}
