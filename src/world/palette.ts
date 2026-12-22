import { LOOKDEV } from "./lookdev";

/** Design tokens from docs/art-direction.md section 4. Every color the world draws comes from here. */
export const PALETTE = LOOKDEV.palette;

/** Index into `roofTones` for the languages we can tell apart, so a district's mix of languages is readable from above. */
export const LANGUAGE_ROOF: Record<string, number> = {
  javascript: 6, // yellow
  typescript: 1, // blue
  tsx: 3, // purple
  python: 4, // teal
  other: 0, // red
};
