/** Design tokens from docs/art-direction.md section 4. Every color the world draws comes from here. */
export const PALETTE = {
  grass: ["#8CCB5E", "#79B84F", "#A3D977"],
  stone: ["#D9CFC1", "#C9BDAA"],
  water: ["#6EC6E8", "#4FA8D1"],
  skyDay: { top: "#BFE6FF", horizon: "#FFF1D6" },
  skyNight: { top: "#1B2145", horizon: "#3B2F63" },
  wood: ["#B9835A", "#8F5E3C"],
  wallPastels: ["#F6E3C4", "#F2C9C0", "#CFE3F2", "#D8EBC9", "#F5DFA6", "#E4D3F0"],
  roofTones: ["#C8553D", "#B5483A", "#4B6FA5", "#6E8B5B", "#8E5A8C", "#E0A03A"],
  signal: { construction: "#F29E38", warning: "#E5484D", new: "#6AD07A" },
  sun: "#FFE6B3",
  windowGlow: "#FFF4DC",
} as const;

/** Index into `wallPastels` for the languages we can tell apart, so a district's mix of languages is readable at a glance. */
export const LANGUAGE_WALL: Record<string, number> = {
  javascript: 4, // yellow
  typescript: 2, // blue
  tsx: 5, // lilac
  python: 3, // green
  other: 0, // cream
};
