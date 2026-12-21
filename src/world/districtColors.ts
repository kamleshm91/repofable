import { hslToHex } from "@/lib/layout/color";
import { clamp } from "@/lib/layout/random";
import type { DistrictLayout } from "@/types";

/** Grey-box ground tile color: a green whose hue comes from the folder path and darkens with depth. */
export function districtColor(d: Pick<DistrictLayout, "tint" | "level">): string {
  const hue = 85 + d.tint * 50;
  const lightness = clamp(0.62 - d.level * 0.035, 0.38, 0.62);
  return hslToHex(hue, 0.38, lightness);
}

export const GROUND_COLOR = "#c9b99a"; // what shows between districts reads as street
export const SKY_COLOR = "#bfe3f5";
export const PLAZA_COLOR = "#e9e1cf";
