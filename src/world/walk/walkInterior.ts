import { KIND_TINT, ROOM_GAP, ROOM_HEIGHT, shade, type InteriorLayout } from "../interiorLayout";
import type { Footprint } from "../stream/collision";

/*
 * The walkable interior (D-034, furnished in D-109). The orbit view's interior is a cutaway dollhouse; walking needs real floors, so the
 * same rooms are laid out as a gallery on one level: each floor (class or "Top level") is a row of rooms opening onto a corridor, the
 * entrance is on the south wall, and every room has a lectern with an open book holding that function's source. Room order and sizes
 * come from `layoutInterior`, so the room count always equals the symbol count the panel shows.
 *
 * Furnished like a house: plank floors, panelled walls under plaster, beams, a runner down each corridor with lamps hanging over it.
 * What a room holds still comes from its function: a window for each exported one (two), a desk and chair per two parameters, a
 * bookcase if it has a doc comment, and a lamp; its rug is the colour of its kind. Everything is boxes, drawn as two InstancedMeshes
 * (lit, and glowing for glass and lamp shades).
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
  /** Euler rotation (radians), for the slanted lectern top and leaning books. */
  rotation?: [number, number, number];
  /** Drawn unlit, glowing: window glass and lamp shades. */
  glow?: boolean;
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
const PLASTER = "#f2e6d0";
const PANEL = "#8a5a3a";
const PANEL_CAP = "#6e4529";
const BEAM = "#7a4e30";
const PLANKS = ["#b98552", "#ad7746", "#c08d5a", "#a9733f"] as const;
const BOOK_COLORS = ["#9b2f2f", "#2f5e9b", "#2f8a5a", "#c99a2e", "#6a3d8a", "#3b3b3b", "#b0562b"] as const;
const WAINSCOT = 0.95;

/** A small deterministic hash for furniture variety (book heights, plank shades), from a string. */
const h32 = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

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

  const box = (x: number, y: number, zc: number, sx: number, sy: number, sz: number, color: string, solid: boolean, opts: { rotation?: [number, number, number]; glow?: boolean } = {}) => {
    boxes.push({ position: [STAGE_X + x * k, y * k, zc * k], scale: [sx * k, sy * k, sz * k], color, ...(opts.rotation ? { rotation: opts.rotation } : {}), ...(opts.glow ? { glow: true } : {}) });
    if (solid) footprints.push({ x: STAGE_X + x * k, z: zc * k, hw: (sx / 2) * k, hd: (sz / 2) * k, rotationY: 0, kind: "building" });
  };
  /** A wall's panelled lower part and moulding on one face: `face` is the face's coordinate, `dir` which way it looks (+1/−1), along x or z. */
  const dress = (along: "x" | "z", face: number, dir: 1 | -1, c0: number, c1: number) => {
    const len = c1 - c0;
    const mid = (c0 + c1) / 2;
    const at = (depthOff: number, y: number, h: number, t: number, color: string) => {
      const d = face + dir * depthOff;
      if (along === "x") box(mid, y, d, len, h, t, color, false);
      else box(d, y, mid, t, h, len, color, false);
    };
    at(0.03, WAINSCOT / 2, WAINSCOT, 0.06, PANEL);
    at(0.05, WAINSCOT, 0.07, 0.1, PANEL_CAP);
    at(0.04, 0.07, 0.14, 0.08, PANEL_CAP);
    at(0.03, H - 0.08, 0.12, 0.07, "#e4d3b5");
  };

  // Plank floor, the whole gallery: boards running front to back, in a few shades.
  const PLANK = 0.55;
  for (let i = 0, x = -width / 2; x < width / 2 - 1e-6; i++, x += PLANK) {
    const w = Math.min(PLANK, width / 2 - x);
    box(x + w / 2, -0.15, back / 2, w - 0.02, 0.3, length, PLANKS[h32(`plank:${i}`) % PLANKS.length], false);
  }
  // Outer walls; the front wall leaves a doorway at x = 0.
  box(-width / 2 - WALL / 2, H / 2, back / 2, WALL, H, length + WALL, PLASTER, true);
  box(width / 2 + WALL / 2, H / 2, back / 2, WALL, H, length + WALL, PLASTER, true);
  box(0, H / 2, back - WALL / 2, width + WALL * 2, H, WALL, PLASTER, true);
  const side = (width - DOOR_GAP) / 2;
  box(-(DOOR_GAP / 2 + side / 2), H / 2, WALL / 2, side, H, WALL, PLASTER, true);
  box(DOOR_GAP / 2 + side / 2, H / 2, WALL / 2, side, H, WALL, PLASTER, true);
  box(0, H - 0.35, WALL / 2, DOOR_GAP, 0.7, WALL, ACCENT, false);
  // The doorway's frame and a mat inside it.
  box(-DOOR_GAP / 2 - 0.08, (H - 0.7) / 2, 0, 0.16, H - 0.7, 0.42, PANEL_CAP, false);
  box(DOOR_GAP / 2 + 0.08, (H - 0.7) / 2, 0, 0.16, H - 0.7, 0.42, PANEL_CAP, false);
  box(0, 0.012, -0.9, DOOR_GAP * 0.8, 0.024, 1.1, "#7a5a3a", false);
  dress("x", 0, -1, -width / 2, -DOOR_GAP / 2 - 0.16);
  dress("x", 0, -1, DOOR_GAP / 2 + 0.16, width / 2);
  dress("z", -width / 2, 1, back, 0);
  dress("z", width / 2, -1, back, 0);
  // Nothing is built outside the front door (the stage stands in open water), so an invisible plug stops the courier stepping out of the doorway: leaving is the key's job.
  footprints.push({ x: STAGE_X, z: 0.75 * k, hw: (DOOR_GAP / 2 + 0.3) * k, hd: 0.3 * k, rotationY: 0, kind: "building" });

  // Beams across the ceiling.
  for (let bz = -1.2; bz > back + 0.6; bz -= 2.6) box(0, H - 0.16, bz, width, 0.22, 0.26, BEAM, false);

  // Each corridor: a runner down its middle and lamps hanging over it.
  fronts.forEach((front, i) => {
    const zc = front + CORRIDOR / 2;
    box(0, 0.015, zc, width - 1.4, 0.03, 1.5, "#9e3b32", false);
    box(0, 0.02, zc, width - 1.9, 0.03, 1.1, "#c45a45", false);
    for (let x = -width / 2 + 3; x < width / 2 - 2; x += 6) {
      box(x, H - 0.45, zc, 0.03, 0.6, 0.03, "#3b2a1e", false);
      box(x, H - 0.8, zc, 0.55, 0.28, 0.55, "#ffe3a3", false, { glow: true });
    }
    void i;
  });

  layout.rooms.forEach((room) => {
    const front = fronts[room.floor] ?? fronts[fronts.length - 1];
    const zc = front - room.depth / 2;
    const tint = KIND_TINT[room.kind];
    const left = room.x - room.width / 2;
    const right = room.x + room.width / 2;
    const rear = front - room.depth;
    const seed = h32(room.id);
    // Its rug, the colour of its kind, with a border.
    box(room.x, 0.012, zc - 0.2, room.width - 1, 0.024, room.depth - 1.4, shade(tint, 0.62), false);
    box(room.x, 0.018, zc - 0.2, room.width - 1.35, 0.024, room.depth - 1.75, shade(tint, 0.86), false);
    // Back wall in its kind's colour above the panelling; side walls a shade lighter.
    box(room.x, H / 2, rear - WALL / 2, room.width + ROOM_GAP, H, WALL, shade(tint, 1.05), true);
    dress("x", rear, 1, left, right);
    box(left - ROOM_GAP / 2, H / 2, zc, ROOM_GAP, H, room.depth, shade(tint, 0.98), true);
    dress("z", left - ROOM_GAP, -1, rear, front);
    dress("z", left, 1, rear, front);
    const last = !layout.rooms.some((o) => o.floor === room.floor && o.x > room.x);
    if (last) {
      box(right + ROOM_GAP / 2, H / 2, zc, ROOM_GAP, H, room.depth, shade(tint, 0.98), true);
      dress("z", right, -1, rear, front);
    }

    const { windows, desks, shelves, lamps } = room.props;
    // Windows on the back wall: glass that glows like daylight, a frame, a cross of glazing bars, a sill and curtains of its colour.
    for (let w = 0; w < windows; w++) {
      const wx = room.x + (windows === 1 ? 0 : (w - 0.5) * 1.5) + (room.width > 5 ? 1.2 : 0);
      const wz = rear + 0.02;
      box(wx, 1.55, wz, 0.9, 1.1, 0.04, "#cfeeff", false, { glow: true });
      box(wx, 1.55, wz + 0.03, 1.02, 0.07, 0.05, "#fbf6ea", false);
      box(wx, 1.55, wz + 0.03, 0.06, 1.1, 0.05, "#fbf6ea", false);
      box(wx, 2.13, wz + 0.04, 1.08, 0.08, 0.08, "#fbf6ea", false);
      box(wx - 0.5, 1.55, wz + 0.04, 0.07, 1.2, 0.08, "#fbf6ea", false);
      box(wx + 0.5, 1.55, wz + 0.04, 0.07, 1.2, 0.08, "#fbf6ea", false);
      box(wx, 0.97, wz + 0.1, 1.2, 0.07, 0.22, "#fbf6ea", false);
      for (const sgn of [-1, 1]) box(wx + sgn * 0.68, 1.5, wz + 0.12, 0.26, 1.35, 0.06, shade(tint, 0.7), false);
      box(wx, 2.2, wz + 0.12, 1.65, 0.05, 0.05, "#5a3a22", false);
    }
    // Desks along the back, each with its chair, papers and an inkwell.
    for (let d = 0; d < desks; d++) {
      const dx = room.x + (d - (desks - 1) / 2) * 1.7;
      const dz = rear + room.depth * 0.22;
      box(dx, 0.76, dz, 1.25, 0.07, 0.68, "#9b6b43", false);
      for (const [lx, lz] of [[-0.55, -0.27], [0.55, -0.27], [-0.55, 0.27], [0.55, 0.27]]) box(dx + lx, 0.37, dz + lz, 0.07, 0.74, 0.07, "#6e4529", false);
      box(dx - 0.2, 0.81, dz - 0.05, 0.36, 0.03, 0.26, "#fbf6ea", false, { rotation: [0, 0.15, 0] });
      box(dx + 0.35, 0.84, dz - 0.12, 0.08, 0.09, 0.08, "#2b2b3a", false);
      // The chair, pulled out in front of the desk.
      const cz = dz + 0.62;
      box(dx, 0.45, cz, 0.46, 0.06, 0.44, "#7a4e30", false);
      box(dx, 0.75, cz + 0.2, 0.46, 0.55, 0.05, "#7a4e30", false);
      for (const [lx, lz] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) box(dx + lx, 0.22, cz + lz, 0.05, 0.44, 0.05, "#5a3a22", false);
      footprints.push({ x: STAGE_X + dx * k, z: (dz + 0.25) * k, hw: 0.65 * k, hd: 0.65 * k, rotationY: 0, kind: "building" });
    }
    // A bookcase against the left wall, its shelves full of books of many heights.
    for (let sh = 0; sh < shelves; sh++) {
      const depth = Math.min(1.8, room.depth - 0.8);
      const bx = left + 0.22;
      box(bx, 1.05, zc, 0.4, 2.1, depth, "#6b4a2f", true);
      for (let row = 0; row < 4; row++) {
        const y = 0.25 + row * 0.5;
        box(bx + 0.21, y - 0.03, zc, 0.04, 0.04, depth - 0.08, "#4f341f", false);
        let along = -depth / 2 + 0.08;
        for (let b = 0; along < depth / 2 - 0.12; b++) {
          const hb = h32(`${room.id}:book:${row}:${b}`);
          const thick = 0.07 + (hb % 5) * 0.012;
          const tall = 0.3 + ((hb >>> 3) % 5) * 0.03;
          box(bx + 0.2, y + tall / 2, zc + along + thick / 2, 0.22, tall, thick, BOOK_COLORS[(hb >>> 7) % BOOK_COLORS.length], false);
          along += thick + 0.01;
        }
      }
    }
    // A floor lamp in a back corner, its shade lit.
    for (let l = 0; l < lamps; l++) {
      const lx = right - 0.55;
      const lz = rear + 0.55;
      box(lx, 0.03, lz, 0.36, 0.06, 0.36, "#3b2a1e", true);
      box(lx, 0.8, lz, 0.05, 1.55, 0.05, "#3b2a1e", false);
      box(lx, 1.62, lz, 0.5, 0.36, 0.5, "#ffd98a", false, { glow: true });
    }
    // A potted plant by the doorway of a roomy room, on the side away from the bookcase.
    if (room.width >= 3.6 && room.depth >= 3) {
      const px = right - 0.45;
      const pz = front - 0.5;
      box(px, 0.2, pz, 0.34, 0.4, 0.34, "#c0623a", true);
      const leaf = ["#3f8f4a", "#4fa457", "#2f7a3e"][seed % 3];
      box(px, 0.58, pz, 0.4, 0.34, 0.4, leaf, false, { rotation: [0, 0.6, 0] });
      box(px, 0.8, pz, 0.26, 0.26, 0.26, leaf, false, { rotation: [0, 0.2, 0] });
    }

    // The lectern stands at the front third of the room, so the book is the first thing you meet from the corridor: a post on a foot,
    // a slanted top, and the book open on it.
    const bz = front - Math.min(room.depth * 0.45, 2.2);
    box(room.x, 0.04, bz, 0.6, 0.08, 0.46, "#6e4529", false);
    box(room.x, 0.5, bz, 0.16, 0.9, 0.16, "#8f5e3c", false);
    footprints.push({ x: STAGE_X + room.x * k, z: bz * k, hw: 0.35 * k, hd: 0.25 * k, rotationY: 0, kind: "building" });
    box(room.x, 1.0, bz, 0.72, 0.06, 0.5, "#8f5e3c", false, { rotation: [0.35, 0, 0] });
    box(room.x - 0.16, 1.05, bz, 0.3, 0.03, 0.4, "#fbf6ea", false, { rotation: [0.35, 0, -0.08] });
    box(room.x + 0.16, 1.05, bz, 0.3, 0.03, 0.4, "#fbf6ea", false, { rotation: [0.35, 0, 0.08] });
    box(room.x, 1.04, bz, 0.04, 0.035, 0.42, shade(tint, 0.55), false, { rotation: [0.35, 0, 0] });
    books.push({ roomId: room.id, name: room.name, x: STAGE_X + room.x * k, z: bz * k });
    // Its name on the back wall (the stage draws a wooden board behind it).
    const boardW = Math.min(room.width * 0.9, 6);
    labels.push({ roomId: room.id, text: room.name === "Whole file" ? "whole file" : room.name, x: STAGE_X + room.x * k, y: 2.35 * k, z: (rear + 0.08) * k, width: boardW * k, mode: "wall" });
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
