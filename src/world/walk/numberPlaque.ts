import type { LotLayout } from "@/types";
import { DOORS } from "../assets";
import { fitScale, pickAsset } from "./buildingKit";

/** A number plaque's face in model units (the kit's door is about 0.5 wide and 0.95 tall). */
export const PLAQUE_SIZE = { w: 0.3, h: 0.2 } as const;
/** Beside the door, at about the top of its frame, just proud of the wall. */
const BESIDE = 0.48;
const HEIGHT = 0.82;
const PROUD = 0.03;

/**
 * Where a house's number plaque hangs (D-097): on the front wall beside the door, on the side towards the middle of the house (so it is not
 * off the corner of a narrow one), facing the street. Null for a house whose model has no door.
 */
export function numberPlaque(lot: LotLayout, isTownHall = false): { x: number; y: number; z: number; rotationY: number; scale: number } | null {
  const asset = pickAsset(lot, isTownHall);
  const d = DOORS[asset.name];
  if (!d) return null;
  const s = fitScale(asset, lot);
  const lx = d[0] + (d[0] > 0 ? -BESIDE : BESIDE);
  const lz = d[2] + PROUD;
  const c = Math.cos(lot.rotationY);
  const sn = Math.sin(lot.rotationY);
  return { x: lot.x + (lx * c + lz * sn) * s, y: (d[1] + HEIGHT) * s, z: lot.z + (-lx * sn + lz * c) * s, rotationY: lot.rotationY, scale: s };
}
