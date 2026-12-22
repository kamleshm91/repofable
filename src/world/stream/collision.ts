import { isOnIsland, type IslandPlan } from "../island";
import type { LayoutModel } from "@/types";
import { CHUNK_SIZE, chunkCoord, chunkKey } from "./chunkIndex";

/** An oriented rectangle on the ground: centre, half sizes, rotation about Y (three.js convention). */
export interface Footprint {
  x: number;
  z: number;
  hw: number;
  hd: number;
  rotationY: number;
  kind: "building" | "fence" | "tree" | "well" | "fountain";
}

export interface CollisionWorld {
  /** Footprints that may touch a circle at (x, z) with radius r. */
  near(x: number, z: number, r: number): Footprint[];
  count: number;
}

/** Decor sizes in world units, before the placement's scale. Small on purpose: sliding along a hedge must feel smooth. */
const DECOR_BOX: Partial<Record<string, { hw: number; hd: number; kind: Footprint["kind"] }>> = {
  tree: { hw: 0.35, hd: 0.35, kind: "tree" },
  well: { hw: 1.1, hd: 1.1, kind: "well" },
  fence: { hw: 1.0, hd: 0.15, kind: "fence" },
};

export function buildFootprints(layout: LayoutModel, buildings?: readonly Footprint[]): Footprint[] {
  const out: Footprint[] = [];
  // The walk scene passes the drawn houses' own footprints; the default is the whole lot.
  if (buildings) out.push(...buildings);
  else for (const l of layout.lots) out.push({ x: l.x, z: l.z, hw: l.width / 2, hd: l.length / 2, rotationY: l.rotationY, kind: "building" });
  for (const d of layout.decor) {
    const box = DECOR_BOX[d.kind];
    if (box) out.push({ x: d.x, z: d.z, hw: box.hw * d.scale, hd: box.hd * Math.max(1, d.scale * 0.5), rotationY: d.rotationY, kind: box.kind });
  }
  for (const m of layout.landmarks) if (m.kind === "fountain") out.push({ x: m.x, z: m.z, hw: 1.6, hd: 1.6, rotationY: 0, kind: "fountain" });
  return out;
}

/** Spatial hash over chunks, so a move only tests footprints in the cells it touches. */
export function buildCollision(layout: LayoutModel, extra: readonly Footprint[] = [], buildings?: readonly Footprint[]): CollisionWorld {
  return indexFootprints([...buildFootprints(layout, buildings), ...extra]);
}

/** The same spatial hash for any footprint list (an interior's walls and furniture, say). */
export function indexFootprints(all: readonly Footprint[]): CollisionWorld {
  const grid = new Map<number, Footprint[]>();
  for (const f of all) {
    const r = Math.hypot(f.hw, f.hd);
    for (let cx = chunkCoord(f.x - r); cx <= chunkCoord(f.x + r); cx++) {
      for (let cz = chunkCoord(f.z - r); cz <= chunkCoord(f.z + r); cz++) {
        const k = chunkKey(cx, cz);
        const cell = grid.get(k);
        if (cell) cell.push(f);
        else grid.set(k, [f]);
      }
    }
  }
  return {
    count: all.length,
    near(x, z, r) {
      const res = new Set<Footprint>();
      for (let cx = chunkCoord(x - r); cx <= chunkCoord(x + r); cx++) {
        for (let cz = chunkCoord(z - r); cz <= chunkCoord(z + r); cz++) {
          const cell = grid.get(chunkKey(cx, cz));
          if (cell) for (const f of cell) res.add(f);
        }
      }
      return [...res];
    },
  };
}

/** Pushes a circle out of an oriented rectangle. Returns the corrected centre, or null when they do not overlap. */
export function pushOut(f: Footprint, x: number, z: number, r: number): { x: number; z: number } | null {
  // Into the rectangle's local frame (rotation about Y by +a maps local +x to (cos a, -sin a) in world x-z).
  const c = Math.cos(f.rotationY);
  const s = Math.sin(f.rotationY);
  const dx = x - f.x;
  const dz = z - f.z;
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const qx = Math.max(-f.hw, Math.min(f.hw, lx));
  const qz = Math.max(-f.hd, Math.min(f.hd, lz));
  let nx = lx - qx;
  let nz = lz - qz;
  let dist = Math.hypot(nx, nz);
  let px: number;
  let pz: number;
  if (dist > 1e-9) {
    if (dist >= r) return null;
    const k = (r - dist) / dist;
    px = nx * k;
    pz = nz * k;
  } else {
    // Centre is inside: leave through the nearest side.
    const ox = f.hw - Math.abs(lx);
    const oz = f.hd - Math.abs(lz);
    if (ox < oz) {
      nx = lx >= 0 ? 1 : -1;
      nz = 0;
      dist = ox;
    } else {
      nx = 0;
      nz = lz >= 0 ? 1 : -1;
      dist = oz;
    }
    px = nx * (dist + r);
    pz = nz * (dist + r);
  }
  // Back to world.
  return { x: x + (px * c + pz * s), z: z + (-px * s + pz * c) };
}

export interface MoveResult {
  x: number;
  z: number;
  /** True when something (a footprint or the water edge) changed the move. */
  blocked: boolean;
}

/**
 * Moves a circle by (dx, dz), sliding along footprints, and keeps it on the island. Iterates a few times because
 * pushing out of one wall can push into another (corners).
 */
export function resolveMove(world: CollisionWorld, island: IslandPlan | null, x: number, z: number, dx: number, dz: number, radius: number): MoveResult {
  let nx = x + dx;
  let nz = z + dz;
  let blocked = false;
  for (let iter = 0; iter < 4; iter++) {
    let moved = false;
    for (const f of world.near(nx, nz, radius)) {
      const p = pushOut(f, nx, nz, radius);
      if (p) {
        nx = p.x;
        nz = p.z;
        blocked = true;
        moved = true;
      }
    }
    if (!moved) break;
  }
  if (island && !isOnIsland(island, nx, nz)) {
    // Try each axis alone so the player slides along the shore instead of sticking.
    if (isOnIsland(island, nx, z)) nz = z;
    else if (isOnIsland(island, x, nz)) nx = x;
    else {
      nx = x;
      nz = z;
    }
    blocked = true;
  }
  return { x: nx, z: nz, blocked };
}

/**
 * How far a third-person camera may sit behind the player along (dx, dz) (a unit vector pointing away from the
 * player) before a wall would be in the way. Marches in small steps and backs off a little from the hit.
 */
export function cameraClearance(world: CollisionWorld, x: number, z: number, dx: number, dz: number, desired: number, radius = 1.2, minDist = 2): number {
  const step = 0.5;
  for (let d = step; d <= desired; d += step) {
    const px = x + dx * d;
    const pz = z + dz * d;
    for (const f of world.near(px, pz, radius)) {
      if (pushOut(f, px, pz, radius)) return Math.max(minDist, d - step * 1.5);
    }
  }
  return desired;
}

export { CHUNK_SIZE };
