import { clamp } from "@/lib/layout/random";
import type { DistrictLayout } from "@/types";
import { PALETTE } from "./palette";

export function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
}

/**
 * Grass tile color: the folder's tint picks a point along the art-direction grasses, so neighbouring folders
 * differ a little, and nesting darkens it slightly. Grass is the default ground now; only roads are sand.
 */
export function districtColor(d: Pick<DistrictLayout, "tint" | "level">, hasSubfolders = false): string {
  const grass = PALETTE.grass;
  // A folder that only holds other folders is the plain base grass, so its children read as slightly different patches.
  if (hasSubfolders) return mixHex(grass[1], grass[2], 0.15 + clamp(d.tint, 0, 1) * 0.1);
  const pos = clamp(d.tint, 0, 0.9999) * (grass.length - 1);
  const i = Math.floor(pos);
  const mixed = mixHex(grass[i], grass[i + 1], pos - i);
  return mixHex(mixed, "#4f7a3a", clamp(d.level * 0.04, 0, 0.2));
}

/** The island's grass: what shows between districts. */
export const GROUND_COLOR: string = PALETTE.grass[1];
/** Sand of paths and the island's rim. */
export const PATH_COLOR: string = PALETTE.stone[0];
export const PATH_EDGE_COLOR: string = PALETTE.stone[1];
export const BEACH_COLOR: string = "#EBD49A";
export const SKY_COLOR: string = PALETTE.skyDay.horizon;
export const PLAZA_COLOR: string = PALETTE.stone[1];
