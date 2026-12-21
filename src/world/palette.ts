/** Design tokens from docs/art-direction.md section 4. Every color the world draws comes from here. */
export const PALETTE = {
  grass: ["#86D14F", "#6FC046", "#A3E066"],
  stone: ["#E9D5A5", "#DCC48C"],
  water: ["#6EC6E8", "#4FA8D1"],
  skyDay: { top: "#4FA9EE", horizon: "#CFEBFF" },
  skyNight: { top: "#1B2145", horizon: "#3B2F63" },
  wood: ["#B9835A", "#8F5E3C"],
  wallPastels: ["#F6E3C4", "#F2C9C0", "#CFE3F2", "#D8EBC9", "#F5DFA6", "#E4D3F0"],
  /** Cream plaster walls; the roof carries the color (and the language), as in the reference town. */
  plaster: ["#FBF0D9", "#F6E4C2", "#FFF7E6"],
  roofTones: ["#D94F3A", "#3F7FD0", "#F0A030", "#8E5AA8", "#2FA7A0", "#9A5B3A", "#E8C030"],
  foliage: ["#5FBF3F", "#4DAE38", "#78CC4A", "#3F9E48"],
  signal: { construction: "#F29E38", warning: "#E5484D", new: "#6AD07A" },
  sun: "#FFE6B3",
  windowGlow: "#FFF4DC",
} as const;

/** Index into `roofTones` for the languages we can tell apart, so a district's mix of languages is readable from above. */
export const LANGUAGE_ROOF: Record<string, number> = {
  javascript: 6, // yellow
  typescript: 1, // blue
  tsx: 3, // purple
  python: 4, // teal
  other: 0, // red
};
