import type { LayoutModel } from "@/types";
import { arrivalAt, nearestRoadPoint } from "./teleport";

/** The map marker the courier is heading for. Module state like the rest of walk state: it is read every frame and by the HUD. */
export const marker = { x: null as number | null, z: null as number | null, label: "", yaw: 0 };

export function setMarker(x: number, z: number, label: string, yaw: number) {
  marker.x = x;
  marker.z = z;
  marker.label = label;
  marker.yaw = yaw;
}

export function clearMarker() {
  marker.x = null;
  marker.z = null;
  marker.label = "";
}

type MapLayout = Pick<LayoutModel, "lots" | "districts" | "roads" | "landmarks">;

export interface Destination {
  /** Where the courier will stand. */
  x: number;
  z: number;
  yaw: number;
  label: string;
}

function inLot(l: LayoutModel["lots"][number], x: number, z: number, pad: number): boolean {
  const c = Math.cos(l.rotationY);
  const n = Math.sin(l.rotationY);
  const lx = (x - l.x) * c - (z - l.z) * n;
  const lz = (x - l.x) * n + (z - l.z) * c;
  return Math.abs(lx) <= l.width / 2 + pad && Math.abs(lz) <= l.length / 2 + pad;
}

/**
 * What a click on the map at (x, z) means. On a house: stand at its door, named after the file. Otherwise: the nearest street point,
 * named after the deepest folder under the click (the standing point is never inside a house or on bare grass far from a street).
 */
export function destinationFor(layout: MapLayout, x: number, z: number, nameOf: (fileId: string) => string, hallId?: string): Destination {
  const lot = layout.lots.find((l) => inLot(l, x, z, 0.6));
  if (lot) {
    const a = arrivalAt(lot, lot.fileId === hallId);
    return { x: a.x, z: a.z, yaw: a.yaw, label: nameOf(lot.fileId) };
  }
  const folders = layout.districts.filter((d) => d.level >= 1 && Math.abs(x - d.x) <= d.width / 2 && Math.abs(z - d.z) <= d.length / 2).sort((a, b) => b.level - a.level);
  const sq = layout.landmarks.find((m) => m.kind === "square");
  const p = nearestRoadPoint(layout, x, z) ?? { x, z };
  const nearSquare = sq && Math.hypot(sq.x - x, sq.z - z) < 12;
  return { x: nearSquare && sq ? sq.x : p.x, z: nearSquare && sq ? sq.z + 8 : p.z, yaw: 0, label: nearSquare ? "Market square" : (folders[0]?.label ?? "Out in the fields") };
}

/** Which way the marker lies from the courier, relative to where the camera looks: 0 straight ahead, positive to the right, in radians. */
export function bearingTo(px: number, pz: number, yaw: number, tx: number, tz: number): number {
  const dx = tx - px;
  const dz = tz - pz;
  // Camera forward at `yaw` is (-sin, -cos); right is (cos, -sin).
  const fwd = dx * -Math.sin(yaw) + dz * -Math.cos(yaw);
  const rgt = dx * Math.cos(yaw) + dz * -Math.sin(yaw);
  return Math.atan2(rgt, fwd);
}

/** Map pixel to world and back for a square canvas showing the whole town. */
export function mapScale(bounds: { width: number; depth: number }, size: number, margin = 12) {
  const k = (size - margin) / Math.max(bounds.width, bounds.depth);
  return {
    k,
    toPx: (x: number, z: number): [number, number] => [size / 2 + x * k, size / 2 + z * k],
    toWorld: (px: number, pz: number): [number, number] => [(px - size / 2) / k, (pz - size / 2) / k],
  };
}
