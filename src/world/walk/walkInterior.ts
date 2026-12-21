import { KIND_TINT, ROOM_GAP, ROOM_HEIGHT, shade, type InteriorLayout } from "../interiorLayout";
import type { Footprint } from "../stream/collision";

/*
 * The walkable interior (D-034). The orbit view's interior is a cutaway dollhouse; walking needs real floors, so the same rooms are laid out
 * as a gallery on one level: each floor (class or "Top level") is a row of rooms opening onto a corridor, the entrance is on the south wall,
 * and every room has a lectern with a book holding that function's source. Room order and sizes come from `layoutInterior`, so the room
 * count always equals the symbol count the panel shows. Everything is boxes, drawn as one InstancedMesh.
 */

/** Where the gallery stands: far east of the town, so it never overlaps it (the island and its hills end well before this). */
export const STAGE_X = 3000;
const CORRIDOR = 4;
const WALL = 0.3;
const DOOR_GAP = 2.4;
const MAX_LABELS = 40;

export interface StageBox {
  position: [number, number, number];
  scale: [number, number, number];
  color: string;
}

export interface StageBook {
  roomId: string;
  name: string;
  x: number;
  z: number;
}

export interface StageLabel {
  roomId: string;
  text: string;
  x: number;
  y: number;
  z: number;
  width: number;
  /** "wall" faces +Z on a back wall, "floor" lies flat. */
  mode: "wall" | "floor";
}

export interface Stage {
  boxes: StageBox[];
  footprints: Footprint[];
  books: StageBook[];
  labels: StageLabel[];
  /** Spot just inside the front door: arrival point and the place to press the key to leave. */
  spawn: { x: number; z: number; yaw: number };
  exit: { x: number; z: number };
  ceiling: StageBox;
  ceilingY: number;
  bounds: { width: number; depth: number };
}

const ACCENT = "#e0b24a";

/** Lays the interior out as a walkable gallery, scaled by `k` (the courier's scale) and centered on x = STAGE_X. */
export function layoutStage(layout: InteriorLayout, k: number): Stage {
  const boxes: StageBox[] = [];
  const footprints: Footprint[] = [];
  const books: StageBook[] = [];
  const labels: StageLabel[] = [];
  const H = ROOM_HEIGHT;

  const width = layout.bounds.width + 2;
  // Row r's front edge (toward the corridor); rows go deeper in -z, each behind its own corridor.
  const fronts: number[] = [];
  let z = 0;
  for (const f of layout.floors) {
    z -= CORRIDOR;
    fronts.push(z);
    z -= f.depth;
  }
  const back = z - 0.5;
  const length = -back;

  const box = (x: number, y: number, zc: number, sx: number, sy: number, sz: number, color: string, solid: boolean) => {
    boxes.push({ position: [STAGE_X + x * k, y * k, zc * k], scale: [sx * k, sy * k, sz * k], color });
    if (solid) footprints.push({ x: STAGE_X + x * k, z: zc * k, hw: (sx / 2) * k, hd: (sz / 2) * k, rotationY: 0, kind: "building" });
  };

  box(0, -0.15, back / 2, width, 0.3, length, "#c9a77c", false);
  // Outer walls; the front wall leaves a doorway at x = 0.
  box(-width / 2 - WALL / 2, H / 2, back / 2, WALL, H, length + WALL, "#efe3cf", true);
  box(width / 2 + WALL / 2, H / 2, back / 2, WALL, H, length + WALL, "#efe3cf", true);
  box(0, H / 2, back - WALL / 2, width + WALL * 2, H, WALL, "#efe3cf", true);
  const side = (width - DOOR_GAP) / 2;
  box(-(DOOR_GAP / 2 + side / 2), H / 2, WALL / 2, side, H, WALL, "#efe3cf", true);
  box(DOOR_GAP / 2 + side / 2, H / 2, WALL / 2, side, H, WALL, "#efe3cf", true);
  box(0, H - 0.35, WALL / 2, DOOR_GAP, 0.7, WALL, ACCENT, false);
  // Nothing is built outside the front door (the stage stands in open water), so an invisible plug stops the courier stepping out of the doorway: leaving is the key's job.
  footprints.push({ x: STAGE_X, z: 0.75 * k, hw: (DOOR_GAP / 2 + 0.3) * k, hd: 0.3 * k, rotationY: 0, kind: "building" });

  layout.rooms.forEach((room) => {
    const front = fronts[room.floor] ?? fronts[fronts.length - 1];
    const zc = front - room.depth / 2;
    const tint = KIND_TINT[room.kind];
    const left = room.x - room.width / 2;
    const rear = front - room.depth;
    box(room.x, 0.02, zc, room.width, 0.04, room.depth, shade(tint, 0.9), false);
    box(room.x, H / 2, rear - WALL / 2, room.width + ROOM_GAP, H, WALL, tint, true);
    box(left - ROOM_GAP / 2, H / 2, zc, ROOM_GAP, H, room.depth, shade(tint, 0.94), true);
    const last = !layout.rooms.some((o) => o.floor === room.floor && o.x > room.x);
    if (last) box(room.x + room.width / 2 + ROOM_GAP / 2, H / 2, zc, ROOM_GAP, H, room.depth, shade(tint, 0.94), true);

    const { windows, desks, shelves, lamps } = room.props;
    for (let w = 0; w < windows; w++) box(room.x + (windows === 1 ? 0 : (w - 0.5) * 1.5) + (room.width > 5 ? 1.2 : 0), 1.6, rear + 0.02, 0.9, 1.1, 0.06, "#9fd3f2", false);
    for (let d = 0; d < desks; d++) box(room.x + (d - (desks - 1) / 2) * 1.7, 0.4, rear + room.depth * 0.22, 1.2, 0.8, 0.7, "#9b6b43", true);
    for (let s = 0; s < shelves; s++) box(left + 0.4, 1, zc, 0.4, 2, Math.min(1.8, room.depth - 0.8), "#6b4a2f", true);
    for (let l = 0; l < lamps; l++) box(room.x + room.width / 2 - 0.6, 0.8, rear + 0.6, 0.25, 1.6, 0.25, "#f3d36b", false);

    // The lectern stands at the front third of the room, so the book is the first thing you meet from the corridor.
    const bz = front - Math.min(room.depth * 0.45, 2.2);
    box(room.x, 0.45, bz, 0.7, 0.9, 0.5, "#8f5e3c", true);
    box(room.x, 0.98, bz, 0.62, 0.1, 0.42, shade(tint, 0.55), false);
    box(room.x, 1.05, bz, 0.5, 0.05, 0.34, "#fbf6ea", false);
    books.push({ roomId: room.id, name: room.name, x: STAGE_X + room.x * k, z: bz * k });
    labels.push({ roomId: room.id, text: room.name === "Whole file" ? "whole file" : room.name, x: STAGE_X + room.x * k, y: 2.35 * k, z: (rear + WALL / 2 + 0.03) * k, width: Math.min(room.width * 0.9, 6) * k, mode: "wall" });
  });

  layout.floors.forEach((f, i) => {
    labels.push({ roomId: `floor:${i}`, text: f.label, x: STAGE_X, y: 0.06 * k, z: (fronts[i] + CORRIDOR / 2) * k, width: Math.min(width * 0.8, 8) * k, mode: "floor" });
  });
  labels.sort((a, b) => (a.mode === b.mode ? 0 : a.mode === "floor" ? -1 : 1));

  return {
    boxes,
    footprints,
    books,
    labels: [...labels.filter((l) => l.mode === "floor"), ...labels.filter((l) => l.mode === "wall").slice(0, MAX_LABELS)],
    spawn: { x: STAGE_X, z: -2.6 * k, yaw: 0 },
    exit: { x: STAGE_X, z: 0 },
    ceiling: { position: [STAGE_X, (H + 0.15) * k, (back / 2) * k], scale: [(width + 0.6) * k, 0.3 * k, (length + 0.6) * k], color: "#f4ead8" },
    ceilingY: H * k,
    bounds: { width: width * k, depth: length * k },
  };
}
