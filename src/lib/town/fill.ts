import { PLOT } from "../scale/bible";
import { round3 } from "../layout/random";
import type { BuildingSpec } from "../village/classify";
import type { Side, TownBlock } from "./types";

/*
 * Plots along the four sides of one block (D-052). Every house gets frontage on a street, its door faces that street, and a
 * 4 m setback holds the door apron (2.5 x 3 m) and the door path. Sides fill in the order N, S, E, W; N and S run the full block
 * width, E and W run between them, so house rectangles of different sides can never overlap. A 3 m corner is kept free for
 * lamps and signposts, and 7 m where two districts meet (the buffer, planted as a hedge or gate).
 */

export const SETBACK = 4;
export const SIDE_GAP = 4; // 2 m of side yard each side (PLOT.sideYard)
export const CORNER = 3;
export const BUFFER = 7;
export const COURT_MIN = 2; // clear courtyard left in the middle of a block
export const BACK = 4.5; // PLOT.backYard

export interface QueueItem {
  id: string; // file id
  folderId: string;
  district: string;
  spec: BuildingSpec;
}

export interface Slot {
  item: QueueItem;
  side: Side;
  /** Position along the side where the frontage starts, and its length. */
  from: number;
  frontage: number;
  depth: number;
}

interface SideState {
  cursor: number;
  depth: number;
  slots: Slot[];
  lastDistrict: string | null;
  closed: boolean;
}

export interface BlockFill {
  block: TownBlock;
  sides: Record<Side, SideState>;
  districts: string[];
  count: number;
  buffers: Array<{ side: Side; at: number; a: string; b: string }>;
}

export const newFill = (block: TownBlock): BlockFill => ({
  block,
  sides: {
    N: { cursor: CORNER, depth: 0, slots: [], lastDistrict: null, closed: false },
    S: { cursor: CORNER, depth: 0, slots: [], lastDistrict: null, closed: false },
    E: { cursor: CORNER, depth: 0, slots: [], lastDistrict: null, closed: false },
    W: { cursor: CORNER, depth: 0, slots: [], lastDistrict: null, closed: false },
  },
  districts: [],
  count: 0,
  buffers: [],
});

export const frontageOf = (it: QueueItem) => it.spec.w + SIDE_GAP;
export const depthOf = (it: QueueItem) => SETBACK + it.spec.l + BACK;

function sideLength(f: BlockFill, side: Side): number {
  const b = f.block;
  if (side === "N" || side === "S") return b.x1 - b.x0;
  return b.z1 - b.z0 - f.sides.N.depth - f.sides.S.depth;
}
function depthCap(f: BlockFill, side: Side): number {
  const b = f.block;
  return side === "N" || side === "S" ? (b.z1 - b.z0 - COURT_MIN) / 2 : (b.x1 - b.x0 - COURT_MIN) / 2;
}

/**
 * Try to place `item` on `side`. Returns false when it does not fit there. `mixing` is true when the block already holds a
 * different district's houses elsewhere (then the first house on a fresh side keeps the full buffer).
 */
export function tryPlace(f: BlockFill, side: Side, item: QueueItem): boolean {
  const s = f.sides[side];
  if (s.closed) return false;
  const fw = frontageOf(item);
  const d = depthOf(item);
  if (d > depthCap(f, side) + 1e-9) return false;
  let start = s.cursor;
  let buffer: { a: string; b: string } | null = null;
  const first = (k: Side) => f.sides[k].slots[0]?.item.district ?? null;
  const last = (k: Side) => f.sides[k].slots[f.sides[k].slots.length - 1]?.item.district ?? null;
  if (s.lastDistrict !== null && s.lastDistrict !== item.district) {
    start += BUFFER - SIDE_GAP / 2;
    buffer = { a: s.lastDistrict, b: item.district };
  }
  // E and W end next to the N and S sides' end houses: keep the district buffer across the corner
  let len = sideLength(f, side) - CORNER;
  if (side === "E" || side === "W") {
    const startNb = side === "W" ? first("N") : last("N");
    const endNb = side === "W" ? last("S") : first("S");
    if (s.slots.length === 0 && startNb && startNb !== item.district) start = Math.max(start, BUFFER);
    if (endNb && endNb !== item.district) len -= BUFFER - CORNER;
  }
  if (start + fw > len + 1e-9) return false;
  if ((side === "N" || side === "S") && Math.max(s.depth, d) + f.sides[side === "N" ? "S" : "N"].depth > f.block.z1 - f.block.z0 - COURT_MIN) return false;
  if ((side === "E" || side === "W") && Math.max(s.depth, d) + f.sides[side === "E" ? "W" : "E"].depth > f.block.x1 - f.block.x0 - COURT_MIN) return false;
  s.slots.push({ item, side, from: start, frontage: fw, depth: d });
  s.cursor = start + fw;
  s.depth = Math.max(s.depth, d);
  s.lastDistrict = item.district;
  if (buffer) f.buffers.push({ side, at: start - BUFFER / 2, ...buffer });
  if (!f.districts.includes(item.district)) f.districts.push(item.district);
  f.count++;
  return true;
}

/** Sides N and S must be final before E and W start (their length depends on both depths). */
export function sideOrder(f: BlockFill): Side[] {
  return ["N", "S", "E", "W"].filter((s) => !f.sides[s as Side].closed) as Side[];
}

export interface Placed {
  slot: Slot;
  x: number;
  z: number;
  rotationY: number;
  /** Front wall center, and the unit vector out of the door. */
  frontX: number;
  frontZ: number;
  outX: number;
  outZ: number;
  /** Where the door path meets the street corridor. */
  roadX: number;
  roadZ: number;
}

/** Turns the slots of a filled block into building centers (world meters). */
export function placeBlock(f: BlockFill): Placed[] {
  const b = f.block;
  const out: Placed[] = [];
  const dN = f.sides.N.depth;
  const dS = f.sides.S.depth;
  for (const side of ["N", "S", "E", "W"] as Side[]) {
    for (const slot of f.sides[side].slots) {
      const c = slot.from + slot.frontage / 2; // house center along the side
      const l = slot.item.spec.l;
      let ox: number, oz: number, ux: number, uz: number, nx: number, nz: number;
      if (side === "N") [ox, oz, ux, uz, nx, nz] = [b.x0, b.z0, 1, 0, 0, 1];
      else if (side === "S") [ox, oz, ux, uz, nx, nz] = [b.x1, b.z1, -1, 0, 0, -1];
      else if (side === "W") [ox, oz, ux, uz, nx, nz] = [b.x0, b.z0 + dN, 0, 1, 1, 0];
      else [ox, oz, ux, uz, nx, nz] = [b.x1, b.z1 - dS, 0, -1, -1, 0];
      const along = c;
      const inward = SETBACK + l / 2;
      const x = ox + ux * along + nx * inward;
      const z = oz + uz * along + nz * inward;
      out.push({
        slot,
        x: round3(x),
        z: round3(z),
        rotationY: round3(Math.atan2(-nx, -nz)),
        frontX: round3(ox + ux * along + nx * SETBACK),
        frontZ: round3(oz + uz * along + nz * SETBACK),
        outX: -nx,
        outZ: -nz,
        roadX: round3(ox + ux * along),
        roadZ: round3(oz + uz * along),
      });
    }
  }
  return out;
}

export const APRON = { w: 2.5, d: 3 } as const;
void PLOT;
