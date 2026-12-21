import { clamp } from "@/lib/layout/random";
import type { DistrictLayout } from "@/types";
import { PALETTE } from "./palette";

export function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
}

/** Ground tile color: the folder's tint picks a point along the three art-direction grasses, and nesting darkens it a little. */
export function districtColor(d: Pick<DistrictLayout, "tint" | "level">, hasSubfolders = false): string {
  if (hasSubfolders) return mixHex(PALETTE.stone[0], PALETTE.grass[2], 0.12 + clamp(d.tint, 0, 1) * 0.12);
  const grass = PALETTE.grass;
  const pos = clamp(d.tint, 0, 0.9999) * (grass.length - 1);
  const i = Math.floor(pos);
  const mixed = mixHex(grass[i], grass[i + 1], pos - i);
  return mixHex(mixed, "#4f7a3a", clamp(d.level * 0.07, 0, 0.45));
}

/** What shows between districts reads as a stone street. */
export const GROUND_COLOR: string = PALETTE.stone[0];
/** Open grass beyond the town. */
// Muted toward stone so the open ground stays calm and the town stands out from it (art-direction rule 4).
export const OUTSKIRTS_COLOR: string = mixHex(PALETTE.grass[1], PALETTE.stone[0], 0.12);
export const SKY_COLOR: string = PALETTE.skyDay.horizon;
export const PLAZA_COLOR: string = PALETTE.stone[1];
