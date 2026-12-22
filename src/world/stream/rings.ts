import { CHUNK_SIZE, chunkCoord, chunkKey, type Chunk, type ChunkIndex } from "./chunkIndex";

/** 0 = near (ring 0-1), 1 = mid (ring 2), 2 = far (ring 3). Beyond far a chunk is not loaded; the skyline stands in. */
export type Lod = 0 | 1 | 2;

export interface RingConfig {
  /** Outer distances in world units, measured from the player to the chunk's nearest edge (Chebyshev). */
  near: number;
  mid: number;
  far: number;
  /** A chunk changes level only after crossing a threshold by this much, so standing on a border never flickers. */
  hysteresis: number;
  /** Seconds of walking ahead used to preload in the walking direction. */
  lookAhead: number;
}

export const DEFAULT_RINGS: RingConfig = { near: CHUNK_SIZE * 1.5, mid: CHUNK_SIZE * 3, far: CHUNK_SIZE * 5, hysteresis: 6, lookAhead: 1.2 };

export interface ChunkChange {
  chunk: Chunk;
  from: Lod | null;
  to: Lod | null;
  /** Distance used for ordering: closest first. */
  distance: number;
}

/** Distance from a point to a chunk's square, 0 inside it. Chebyshev, to make the rings square like the grid. */
export function chunkDistance(cx: number, cz: number, x: number, z: number): number {
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;
  const dx = Math.max(x0 - x, 0, x - (x0 + CHUNK_SIZE));
  const dz = Math.max(z0 - z, 0, z - (z0 + CHUNK_SIZE));
  return Math.max(dx, dz);
}

/** Level for a distance with hysteresis: a chunk keeps its level inside the margin around each threshold. */
export function levelFor(distance: number, current: Lod | null, cfg: RingConfig): Lod | null {
  const h = cfg.hysteresis;
  const edges = [cfg.near, cfg.mid, cfg.far];
  // Without a current level, take the plain answer.
  if (current === null) {
    for (let i = 0; i < 3; i++) if (distance <= edges[i]) return i as Lod;
    return null;
  }
  // Moving outward needs distance > edge + h; moving inward needs distance <= edge - h.
  let level: number = current;
  while (level < 3 && distance > edges[level] + h) level++;
  while (level > 0 && distance <= edges[level - 1] - h) level--;
  return level === 3 ? null : (level as Lod);
}

/** Tracks which chunks are loaded at which level as the player walks, and reports only what changed. */
export class StreamPlanner {
  readonly loaded = new Map<number, Lod>();

  private cfg: RingConfig;

  constructor(
    private readonly index: ChunkIndex,
    cfg: RingConfig = DEFAULT_RINGS,
  ) {
    this.cfg = cfg;
  }

  /** Changes the ring sizes (a quality tier change). Loaded chunks move to their new level on the next update. */
  setConfig(cfg: RingConfig) {
    this.cfg = cfg;
  }

  update(x: number, z: number, vx = 0, vz = 0): ChunkChange[] {
    const cfg = this.cfg;
    const px = x + vx * cfg.lookAhead;
    const pz = z + vz * cfg.lookAhead;
    const out: ChunkChange[] = [];
    const reach = cfg.far + cfg.hysteresis;
    const c0x = chunkCoord(Math.min(px, x) - reach);
    const c1x = chunkCoord(Math.max(px, x) + reach);
    const c0z = chunkCoord(Math.min(pz, z) - reach);
    const c1z = chunkCoord(Math.max(pz, z) + reach);
    const seen = new Set<number>();
    for (let cx = Math.max(c0x, this.index.min.cx); cx <= Math.min(c1x, this.index.max.cx); cx++) {
      for (let cz = Math.max(c0z, this.index.min.cz); cz <= Math.min(c1z, this.index.max.cz); cz++) {
        const chunk = this.index.get(cx, cz);
        if (!chunk) continue;
        const k = chunkKey(cx, cz);
        seen.add(k);
        // Take the nearer of the player and the look-ahead point so walking ahead only ever loads more.
        const d = Math.min(chunkDistance(cx, cz, x, z), chunkDistance(cx, cz, px, pz));
        const from = this.loaded.get(k) ?? null;
        const to = levelFor(d, from, cfg);
        if (to !== from) {
          if (to === null) this.loaded.delete(k);
          else this.loaded.set(k, to);
          out.push({ chunk, from, to, distance: d });
        }
      }
    }
    // Loaded chunks that fell out of the scanned window are far away: unload them.
    for (const [k, lod] of this.loaded) {
      if (seen.has(k)) continue;
      const chunk = this.chunkByKey(k);
      if (!chunk) continue;
      this.loaded.delete(k);
      out.push({ chunk, from: lod, to: null, distance: Infinity });
    }
    // Loads first (closest first), then unloads, so the player never stands in an empty hole.
    out.sort((a, b) => (a.to === null ? 1 : 0) - (b.to === null ? 1 : 0) || a.distance - b.distance);
    return out;
  }

  private chunkByKey(k: number): Chunk | undefined {
    return this.index.cells.get(k);
  }
}

/** The default rings scaled by a quality tier's factor; hysteresis and look-ahead stay as they are. */
export function scaleRings(base: RingConfig, factor: number): RingConfig {
  return { ...base, near: base.near * factor, mid: base.mid * factor, far: base.far * factor };
}

/**
 * Rings for a moving courier: the faster the ride, the further the town is loaded around the player and ahead of them, so streaming
 * never pops in front of a tricycle at 20 units a second. At walking pace (under 6 units/s) the base rings are used unchanged.
 */
export function ringsForSpeed(base: RingConfig, speed: number): RingConfig {
  const extra = Math.max(0, speed - 6);
  const grow = 1 + Math.min(0.6, extra / 40);
  return { ...base, near: base.near * grow, mid: base.mid * grow, far: base.far * grow, lookAhead: base.lookAhead + Math.min(2.4, extra / 8) };
}

/** Milliseconds of chunk work allowed per frame: 2 ms at walking pace, up to 6 ms at full tricycle speed. */
export function frameBudgetForSpeed(speed: number): number {
  return 2 + Math.min(4, Math.max(0, speed - 6) / 4);
}
