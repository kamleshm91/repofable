import type { LayoutModel } from "@/types";

/** World units per chunk side (docs/architecture.md section 13). */
export const CHUNK_SIZE = 32;

/** What lives in one chunk. Lists hold indices into the layout's arrays, so the index stays small. */
export interface Chunk {
  cx: number;
  cz: number;
  /** Lots, decor and landmarks belong to exactly one chunk: the one holding their centre. */
  lots: number[];
  decor: number[];
  landmarks: number[];
  /** Roads and districts can touch several chunks; a renderer draws each id once even when several chunks are loaded. */
  roads: number[];
  districts: number[];
}

export interface ChunkIndex {
  cells: Map<number, Chunk>;
  /** Inclusive chunk coordinates that hold anything. */
  min: { cx: number; cz: number };
  max: { cx: number; cz: number };
  get(cx: number, cz: number): Chunk | undefined;
}

const OFFSET = 1 << 15;
/** A numeric key (no string allocation) for chunk coordinates in [-32768, 32767]. */
export function chunkKey(cx: number, cz: number): number {
  return (cx + OFFSET) * 65536 + (cz + OFFSET);
}

export function chunkCoord(v: number): number {
  return Math.floor(v / CHUNK_SIZE);
}

function empty(cx: number, cz: number): Chunk {
  return { cx, cz, lots: [], decor: [], landmarks: [], roads: [], districts: [] };
}

/** Buckets the whole layout into a grid of chunks. Pure and deterministic: same layout, same index. */
export function buildChunkIndex(layout: LayoutModel): ChunkIndex {
  const cells = new Map<number, Chunk>();
  const at = (cx: number, cz: number) => {
    const k = chunkKey(cx, cz);
    let c = cells.get(k);
    if (!c) {
      c = empty(cx, cz);
      cells.set(k, c);
    }
    return c;
  };
  layout.lots.forEach((l, i) => at(chunkCoord(l.x), chunkCoord(l.z)).lots.push(i));
  layout.decor.forEach((d, i) => at(chunkCoord(d.x), chunkCoord(d.z)).decor.push(i));
  layout.landmarks.forEach((m, i) => at(chunkCoord(m.x), chunkCoord(m.z)).landmarks.push(i));

  layout.roads.forEach((r, i) => {
    const seen = new Set<number>();
    for (let s = 0; s + 1 < r.points.length; s++) {
      const a = r.points[s];
      const b = r.points[s + 1];
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CHUNK_SIZE / 2)));
      for (let t = 0; t <= steps; t++) {
        const x = a.x + ((b.x - a.x) * t) / steps;
        const z = a.z + ((b.z - a.z) * t) / steps;
        const cx = chunkCoord(x);
        const cz = chunkCoord(z);
        const k = chunkKey(cx, cz);
        if (!seen.has(k)) {
          seen.add(k);
          at(cx, cz).roads.push(i);
        }
      }
    }
  });
  layout.districts.forEach((d, i) => {
    const x0 = chunkCoord(d.x - d.width / 2);
    const x1 = chunkCoord(d.x + d.width / 2);
    const z0 = chunkCoord(d.z - d.length / 2);
    const z1 = chunkCoord(d.z + d.length / 2);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) at(cx, cz).districts.push(i);
  });

  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const c of cells.values()) {
    minX = Math.min(minX, c.cx);
    maxX = Math.max(maxX, c.cx);
    minZ = Math.min(minZ, c.cz);
    maxZ = Math.max(maxZ, c.cz);
  }
  if (cells.size === 0) minX = minZ = maxX = maxZ = 0;
  return { cells, min: { cx: minX, cz: minZ }, max: { cx: maxX, cz: maxZ }, get: (cx, cz) => cells.get(chunkKey(cx, cz)) };
}
