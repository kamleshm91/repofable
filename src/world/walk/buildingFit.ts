import type { LayoutModel } from "@/types";
import { boxOnStreet, streetIndex, townStreets } from "../streetNetwork";
import { capScale, fitScale, pickAsset } from "./buildingKit";

/** The smallest a building is shrunk to to keep it off a street; below this the house would read as a shed. */
export const STREET_FIT_FLOOR = 1.5;
const done = new WeakSet<LayoutModel["lots"]>();

/**
 * Kit buildings are never smaller than MIN_SCALE, so on a small plot they overhang it, and now and then the overhang reaches a street
 * (D-095): the house stands on the footpath and traffic has to turn round in front of it. Each such building is shrunk, just enough to
 * stand clear (a binary search on its scale, down to `STREET_FIT_FLOOR`, or for a plot right beside a street down to the scale that fits
 * the plot itself). Every reader of `fitScale` (renderer, doors, chimneys,
 * collision) then sees the same size. Call once per layout, before anything is drawn or planned; later calls do nothing.
 */
export function fitBuildingsToStreets(layout: Pick<LayoutModel, "roads" | "lots" | "landmarks"> & Partial<Pick<LayoutModel, "bounds">>): void {
  if (done.has(layout.lots)) return;
  done.add(layout.lots);
  const all = townStreets(layout).filter((r) => r.kind !== "bridge");
  const near = streetIndex(all);
  const hall = layout.landmarks.find((l) => l.kind === "town_hall")?.refId;
  for (const lot of layout.lots) {
    const asset = pickAsset(lot, lot.fileId === hall);
    // Only the streets the biggest this building could be (MAX_SCALE) might reach.
    const streets = near(lot.x, lot.z, (Math.hypot(asset.width, asset.depth) * 4.2) / 2 + 1);
    if (streets.length === 0) continue;
    const box = (k: number) => ({ x: lot.x, z: lot.z, hw: (asset.width * k) / 2, hd: (asset.depth * k) / 2, rotationY: lot.rotationY });
    const full = fitScale(asset, lot);
    if (!boxOnStreet(box(full), streets, 0.2)) continue;
    // Shrink no further than the floor, unless only a building that fits its own plot (which keeps off every street) will do.
    const plot = Math.min(lot.width / asset.width, lot.length / asset.depth) * 0.94;
    let lo = boxOnStreet(box(STREET_FIT_FLOOR), streets, 0.2) ? Math.min(STREET_FIT_FLOOR, plot) : STREET_FIT_FLOOR;
    let hi = lo < STREET_FIT_FLOOR ? STREET_FIT_FLOOR : full;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (boxOnStreet(box(mid), streets, 0.2)) hi = mid;
      else lo = mid;
    }
    capScale(lot, lo);
  }
}
