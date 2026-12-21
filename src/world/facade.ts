import type { LotLayout } from "@/types";
import { rotateOffset } from "./pieces";

/** Near-view detail: windows and a door, placed on the walls of a building. Only built for buildings close to the camera. */
export interface FacadeItem {
  kind: "window" | "door";
  position: [number, number, number];
  rotationY: number;
  scale: [number, number, number];
}

const SPACING = 3.2;
const FLOOR = 3;
export const MAX_WINDOWS_PER_LOT = 48;
const WINDOW: [number, number, number] = [1.1, 1.4, 1];
const DOOR: [number, number, number] = [1.3, 2.2, 1];

/** Facing of each wall in local space: where its outward normal points, as a rotation about Y (0 faces +z). */
const SIDES = [
  { normal: [0, 1] as const, turn: 0, span: "w" as const },
  { normal: [0, -1] as const, turn: Math.PI, span: "w" as const },
  { normal: [1, 0] as const, turn: Math.PI / 2, span: "l" as const },
  { normal: [-1, 0] as const, turn: -Math.PI / 2, span: "l" as const },
];

/**
 * Windows in rows on every wall, one row per floor, evenly spaced; and a door in the middle of the front wall.
 * Capped at MAX_WINDOWS_PER_LOT so even a tall tower stays within the near-detail triangle budget.
 */
export function facadeFor(lot: LotLayout): FacadeItem[] {
  const items: FacadeItem[] = [];
  const floors = Math.max(1, Math.round(lot.height / FLOOR));
  let windows = 0;
  for (const side of SIDES) {
    const length = side.span === "w" ? lot.width : lot.length;
    const depth = side.span === "w" ? lot.length : lot.width;
    const count = Math.max(1, Math.floor((length - 1.2) / SPACING));
    for (let floor = 0; floor < floors; floor++) {
      for (let i = 0; i < count; i++) {
        const isDoorSlot = side.turn === 0 && floor === 0 && i === Math.floor(count / 2);
        const along = (i - (count - 1) / 2) * SPACING;
        const [nx, nz] = side.normal;
        // Position in local space: along the wall, out to its surface.
        const lx = side.span === "w" ? along : nx * (depth / 2);
        const lz = side.span === "w" ? nz * (depth / 2) : along;
        const [dx, dz] = rotateOffset(lx, lz, lot.rotationY);
        if (isDoorSlot) {
          items.push({ kind: "door", position: [lot.x + dx, 0, lot.z + dz], rotationY: lot.rotationY + side.turn, scale: DOOR });
        } else if (windows < MAX_WINDOWS_PER_LOT) {
          windows++;
          items.push({ kind: "window", position: [lot.x + dx, floor * FLOOR + 1.0, lot.z + dz], rotationY: lot.rotationY + side.turn, scale: WINDOW });
        }
      }
    }
  }
  return items;
}

/** The lots to detail: nearest first, within `radius` of the center, and only those the caller wants shown. */
export function selectNear(lots: readonly LotLayout[], center: { x: number; z: number }, radius: number, wanted: (lot: LotLayout) => boolean, limit: number): LotLayout[] {
  const picked: Array<{ lot: LotLayout; d: number }> = [];
  for (const lot of lots) {
    const d = Math.hypot(lot.x - center.x, lot.z - center.z);
    if (d <= radius && wanted(lot)) picked.push({ lot, d });
  }
  // Ties by id keep the choice stable when the camera moves by a hair.
  picked.sort((a, b) => a.d - b.d || (a.lot.fileId < b.lot.fileId ? -1 : 1));
  return picked.slice(0, limit).map((p) => p.lot);
}
