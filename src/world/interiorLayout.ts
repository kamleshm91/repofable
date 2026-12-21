import { hash32 } from "@/lib/layout";
import { clamp } from "@/lib/layout/random";
import { flattenSymbols } from "@/lib/code/inspect";
import type { LotLayout, SymbolKind, SymbolNode } from "@/types";

/*
 * Interior rules (D-020). All sizes are world units.
 *
 * - Every symbol is exactly one room, so the room count equals the symbol count shown in the panel.
 *   A class is a floor: its own room (the "lobby") comes first, then its methods in source order.
 *   Everything that is not a class sits on the "Top level" floor.
 * - A floor holds at most MAX_ROOMS_PER_FLOOR rooms. A bigger group continues on the floor above,
 *   so a file with hundreds of functions becomes a tall, narrow building instead of a huge flat one.
 * - Room size reflects length: side = 3 + 0.55 * sqrt(lines), at most 9. A seeded stretch from the
 *   symbol id turns it into a rectangle, so the same file always looks the same.
 * - Props: a window on the back wall (two if the symbol is exported), one desk per two parameters
 *   (at most three), a bookshelf if it has a doc comment, and a lamp in every room.
 * - A file without symbols (or whose parse failed) is a single "open room".
 */

export const MAX_ROOMS_PER_FLOOR = 8;
export const ROOM_GAP = 0.3;
export const SLAB = 0.3;
export const ROOM_HEIGHT = 2.9;
export const FLOOR_PITCH = SLAB + ROOM_HEIGHT;
const WALL = 0.25;
const MIN_SIDE = 3;
const MAX_SIDE = 9;
const MIN_DEPTH = 2.4;

export type RoomKind = SymbolKind | "open";

export interface RoomProps {
  windows: number;
  desks: number;
  shelves: number;
  lamps: number;
}

export interface RoomLayout {
  /** The symbol id, or `{fileId}#open` for the open room. Unique within the interior. */
  id: string;
  symbolId: string | null;
  name: string;
  kind: RoomKind;
  floor: number;
  /** Center of the room's floor slab, in interior coordinates (origin at the building's center, on the ground). */
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  startLine: number;
  endLine: number;
  signature?: string;
  params: string[];
  exported: boolean;
  props: RoomProps;
}

export interface FloorLayout {
  index: number;
  label: string;
  y: number;
  width: number;
  depth: number;
  roomCount: number;
}

export interface InteriorLayout {
  fileId: string;
  floors: FloorLayout[];
  rooms: RoomLayout[];
  bounds: { width: number; height: number; depth: number };
}

export type PartKind = "foundation" | "roof" | "slab" | "back" | "left" | "right" | "window" | "desk" | "shelf" | "lamp";

/** One box of the interior. All parts are boxes, so the whole interior is a single InstancedMesh. */
export interface Part {
  /** Index into `rooms`, or -1 for the shell (foundation and roof), which is not clickable. */
  room: number;
  kind: PartKind;
  position: [number, number, number];
  scale: [number, number, number];
  color: string;
}

export const KIND_TINT: Record<RoomKind, string> = {
  class: "#d9c6f0",
  method: "#c6dcf5",
  function: "#cdebc9",
  component: "#f5cfe0",
  interface: "#c4ebe6",
  type: "#e3e8bd",
  enum: "#f6dfb5",
  constant: "#dddddd",
  open: "#efe6d4",
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const isWholeFile = (s: SymbolNode) => s.name === "(file)";

function lineCount(s: { startLine: number; endLine: number }): number {
  return Math.max(1, s.endLine - s.startLine + 1);
}

export function roomSize(id: string, lines: number): { width: number; depth: number } {
  const side = clamp(MIN_SIDE + 0.55 * Math.sqrt(lines), MIN_SIDE, MAX_SIDE);
  const stretch = 1 + 0.35 * ((hash32(id) % 1000) / 1000);
  return { width: round2(side * stretch), depth: round2(Math.max(MIN_DEPTH, side / stretch)) };
}

export function roomProps(s: Pick<SymbolNode, "params" | "doc" | "exported">, width: number): RoomProps {
  const fitsAcross = (itemWidth: number) => Math.max(1, Math.floor((width - 0.6) / itemWidth));
  return {
    windows: Math.min(s.exported ? 2 : 1, fitsAcross(1.4)),
    desks: Math.min(3, Math.ceil((s.params?.length ?? 0) / 2), fitsAcross(1.7)),
    shelves: s.doc ? 1 : 0,
    lamps: 1,
  };
}

interface Draft {
  symbol: SymbolNode | null;
  name: string;
  kind: RoomKind;
}

/** Splits symbols into floors: "Top level" first, then one per class. Each floor is a list of room drafts. */
function groupFloors(symbols: readonly SymbolNode[]): Array<{ label: string; rooms: Draft[] }> {
  const topLevel: Draft[] = [];
  const classFloors: Array<{ label: string; rooms: Draft[] }> = [];
  for (const symbol of symbols) {
    if (symbol.symbolKind === "class") {
      const rooms = flattenSymbols([symbol]).map(({ symbol: s }) => ({ symbol: s, name: s.name, kind: s.symbolKind }));
      classFloors.push({ label: symbol.name, rooms });
    } else {
      for (const { symbol: s } of flattenSymbols([symbol])) topLevel.push({ symbol: s, name: s.name, kind: s.symbolKind });
    }
  }
  return [...(topLevel.length ? [{ label: "Top level", rooms: topLevel }] : []), ...classFloors];
}

export function layoutInterior(fileId: string, allSymbols: readonly SymbolNode[], totalLines: number): InteriorLayout {
  const symbols = allSymbols.filter((s) => !isWholeFile(s));
  const wholeFile = allSymbols.find(isWholeFile);

  let groups = groupFloors(symbols);
  if (groups.length === 0) {
    groups = [{ label: "Open room", rooms: [{ symbol: wholeFile ?? null, name: "Whole file", kind: "open" }] }];
  }

  const floors: FloorLayout[] = [];
  const rooms: RoomLayout[] = [];
  for (const group of groups) {
    const pages = Math.ceil(group.rooms.length / MAX_ROOMS_PER_FLOOR);
    for (let page = 0; page < pages; page++) {
      const chunk = group.rooms.slice(page * MAX_ROOMS_PER_FLOOR, (page + 1) * MAX_ROOMS_PER_FLOOR);
      const floorIndex = floors.length;
      const y = floorIndex * FLOOR_PITCH;
      const sized = chunk.map((d) => {
        const id = d.symbol && !isWholeFile(d.symbol) ? d.symbol.id : d.symbol?.id ?? `${fileId}#open`;
        const lines = d.symbol ? lineCount(d.symbol) : Math.max(1, totalLines);
        return { d, id, lines, ...roomSize(id, lines) };
      });
      const width = sized.reduce((sum, r) => sum + r.width, 0) + ROOM_GAP * (sized.length - 1);
      const depth = Math.max(...sized.map((r) => r.depth));
      let cursor = -width / 2;
      for (const r of sized) {
        const s = r.d.symbol;
        rooms.push({
          id: r.id,
          symbolId: s && !isWholeFile(s) ? s.id : null,
          name: r.d.name,
          kind: r.d.kind,
          floor: floorIndex,
          x: round2(cursor + r.width / 2),
          y,
          // Rooms are aligned at the back wall; the front is open.
          z: round2(-depth / 2 + r.depth / 2),
          width: r.width,
          depth: r.depth,
          startLine: s?.startLine ?? 1,
          endLine: s?.endLine ?? Math.max(1, totalLines),
          signature: s?.signature,
          params: s?.params ?? [],
          exported: s?.exported ?? false,
          props: s ? roomProps(s, r.width) : { windows: 2, desks: 0, shelves: 0, lamps: 1 },
        });
        cursor += r.width + ROOM_GAP;
      }
      const label = pages > 1 ? `${group.label} (${page + 1}/${pages})` : group.label;
      floors.push({ index: floorIndex, label, y, width: round2(width), depth: round2(depth), roomCount: chunk.length });
    }
  }

  const width = Math.max(...floors.map((f) => f.width)) + 0.8;
  const depth = Math.max(...floors.map((f) => f.depth)) + 0.8;
  return { fileId, floors, rooms, bounds: { width: round2(width), height: round2(floors.length * FLOOR_PITCH + 0.4), depth: round2(depth) } };
}

/** The symbol count the panel shows: every real symbol, nested ones included, the whole-file stand-in excluded. */
export function roomCountOf(layout: InteriorLayout): number {
  return layout.rooms.filter((r) => r.kind !== "open").length;
}

export function shade(hex: string, factor: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.round(clamp(((n >> shift) & 255) * factor, 0, 255));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0")}`;
}

/** Every box of the interior, in local coordinates. Order is stable, so instance ids are stable. */
export function buildParts(layout: InteriorLayout): Part[] {
  const parts: Part[] = [];
  const topY = layout.floors.length * FLOOR_PITCH;
  parts.push({ room: -1, kind: "foundation", position: [0, -0.15, 0], scale: [layout.bounds.width, 0.3, layout.bounds.depth], color: "#8a7a62" });
  parts.push({ room: -1, kind: "roof", position: [0, topY + 0.1, 0], scale: [layout.bounds.width, 0.4, layout.bounds.depth], color: "#b5654a" });

  layout.rooms.forEach((room, i) => {
    const tint = KIND_TINT[room.kind];
    const floorTop = room.y + SLAB;
    const back = room.z - room.depth / 2;
    const left = room.x - room.width / 2;
    parts.push({ room: i, kind: "slab", position: [room.x, room.y + SLAB / 2, room.z], scale: [room.width, SLAB, room.depth], color: shade(tint, 0.82) });
    parts.push({ room: i, kind: "back", position: [room.x, floorTop + ROOM_HEIGHT / 2, back + WALL / 2], scale: [room.width, ROOM_HEIGHT, WALL], color: tint });
    parts.push({ room: i, kind: "left", position: [left + WALL / 2, floorTop + ROOM_HEIGHT / 2, room.z], scale: [WALL, ROOM_HEIGHT, room.depth], color: shade(tint, 0.94) });
    const isLastInRow = !layout.rooms.some((o) => o.floor === room.floor && o.x > room.x);
    if (isLastInRow) {
      parts.push({ room: i, kind: "right", position: [room.x + room.width / 2 - WALL / 2, floorTop + ROOM_HEIGHT / 2, room.z], scale: [WALL, ROOM_HEIGHT, room.depth], color: shade(tint, 0.94) });
    }

    const { windows, desks, shelves, lamps } = room.props;
    for (let w = 0; w < windows; w++) {
      const x = room.x + (windows === 1 ? 0 : (w - 0.5) * 1.5);
      parts.push({ room: i, kind: "window", position: [x, floorTop + 1.6, back + WALL + 0.02], scale: [0.9, 1.1, 0.06], color: "#9fd3f2" });
    }
    for (let d = 0; d < desks; d++) {
      const x = room.x + (d - (desks - 1) / 2) * 1.7;
      parts.push({ room: i, kind: "desk", position: [x, floorTop + 0.4, room.z + room.depth * 0.1], scale: [1.2, 0.8, 0.7], color: "#9b6b43" });
    }
    for (let s = 0; s < shelves; s++) {
      parts.push({ room: i, kind: "shelf", position: [left + WALL + 0.25, floorTop + 1, room.z], scale: [0.4, 2, Math.min(1.8, room.depth - 0.8)], color: "#6b4a2f" });
    }
    for (let l = 0; l < lamps; l++) {
      parts.push({ room: i, kind: "lamp", position: [room.x + room.width / 2 - 0.6, floorTop + 0.8, back + 0.6], scale: [0.25, 1.6, 0.25], color: "#f3d36b" });
    }
  });
  return parts;
}

/** The interior's footprint in town coordinates, centered on the lot. */
export function interiorFootprint(layout: InteriorLayout, lot: Pick<LotLayout, "x" | "z">) {
  return { x: lot.x, z: lot.z, halfWidth: layout.bounds.width / 2, halfDepth: layout.bounds.depth / 2 };
}

/** Other buildings that the entered one's interior would cut through: they are hidden while it is open. */
export function lotsInTheWay(layout: InteriorLayout, entered: LotLayout, lots: readonly LotLayout[], margin = 1): Set<string> {
  const f = interiorFootprint(layout, entered);
  const hidden = new Set<string>();
  for (const lot of lots) {
    if (lot.fileId === entered.fileId) continue;
    const overlapX = Math.abs(lot.x - f.x) < f.halfWidth + lot.width / 2 + margin;
    const overlapZ = Math.abs(lot.z - f.z) < f.halfDepth + lot.length / 2 + margin;
    if (overlapX && overlapZ) hidden.add(lot.fileId);
  }
  return hidden;
}

export function roomWorldCenter(room: RoomLayout, lot: Pick<LotLayout, "x" | "z">): [number, number, number] {
  return [lot.x + room.x, room.y + SLAB + ROOM_HEIGHT / 2, lot.z + room.z];
}
