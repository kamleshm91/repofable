/*
 * Watering the flowers (D-110). Every flowerbed the PropLayer draws (street beds, yard beds, the square's rings, the greens') can be
 * watered: the courier tips a can over it, water falls, and blossoms open on the bed and stay a while. A bed just watered cannot be
 * watered again until it has dried out. Plain module state, written outside React's render, like `feeding`.
 */
import { PROP_ASSETS } from "../assets";
import type { PropItem } from "./propPlan";

/** Seconds the can pours, how long the blossoms stay open, and how long until the bed wants water again. */
export const POUR_TIME = 2.4;
export const BLOOM_TIME = 45;
export const DRY_TIME = 60;

export interface FlowerBed {
  id: string;
  x: number;
  z: number;
  /** Half its width, world units. */
  r: number;
  /** Its flowers' colour, for the blossoms. */
  accent: string;
}

export interface Watered {
  /** Clock time the pouring began. */
  t0: number;
  /** Where the courier stood, so the can tips from that side. */
  fromX: number;
  fromZ: number;
  bed: FlowerBed;
}

const CELL = 24;
/** What counts as a flowerbed: a kyari (flowers-a), and the clumps planted out in the square's beds (flowers-b, D-116). */
const FLOWER_ASSETS = new Map(PROP_ASSETS.filter((a) => a.name === "flowers-a" || a.name === "flowers-b").map((a) => [a.name, a]));

export interface BedIndex {
  beds: FlowerBed[];
  cells: Map<string, number[]>;
}

/** The flowerbeds among a town's props, bucketed on a grid so finding the nearest is cheap however many there are. */
export function indexBeds(items: readonly PropItem[]): BedIndex {
  const beds: FlowerBed[] = [];
  const cells = new Map<string, number[]>();
  const seen = new Set<string>();
  for (const it of items) {
    const FLOWER = FLOWER_ASSETS.get(it.asset);
    if (!FLOWER) continue;
    const id = `${it.x.toFixed(2)}:${it.z.toFixed(2)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const r = (Math.max(FLOWER?.width ?? 1.2, FLOWER?.depth ?? 1.2) / 2) * it.scale;
    const key = `${Math.floor(it.x / CELL)},${Math.floor(it.z / CELL)}`;
    const list = cells.get(key) ?? cells.set(key, []).get(key)!;
    list.push(beds.length);
    beds.push({ id, x: it.x, z: it.z, r, accent: it.accent });
  }
  return { beds, cells };
}

export const watering = {
  index: { beds: [], cells: new Map() } as BedIndex,
  entries: new Map<string, Watered>(),
  /** Beds watered this session. */
  count: 0,
  /** The effect layer's clock at its last frame. */
  now: 0,
};

/** Is the bed thirsty at time t (never watered, or dried out since)? */
export const thirsty = (id: string, t: number): boolean => {
  const e = watering.entries.get(id);
  return !e || t - e.t0 >= DRY_TIME;
};

/** The nearest thirsty bed whose edge is within `reach` of a point, or null. */
export function nearestBed(index: BedIndex, x: number, z: number, reach: number, t: number): FlowerBed | null {
  let best: FlowerBed | null = null;
  let bd = Infinity;
  const cx = Math.floor(x / CELL);
  const cz = Math.floor(z / CELL);
  for (let i = cx - 1; i <= cx + 1; i++) {
    for (let j = cz - 1; j <= cz + 1; j++) {
      for (const k of index.cells.get(`${i},${j}`) ?? []) {
        const b = index.beds[k];
        const d = Math.hypot(b.x - x, b.z - z) - b.r;
        if (d < reach && d < bd && thirsty(b.id, t)) {
          bd = d;
          best = b;
        }
      }
    }
  }
  return best;
}

/** Starts watering a bed; false when it is still wet. */
export function startWatering(bed: FlowerBed, t: number, fromX: number, fromZ: number): boolean {
  if (!thirsty(bed.id, t)) return false;
  watering.entries.set(bed.id, { t0: t, fromX, fromZ, bed });
  watering.count++;
  return true;
}

/** How open a watered bed's blossoms are at time t: 0 before the water has soaked in, up to 1, and back to 0 as they close. */
export function bloomOf(e: Watered, t: number): number {
  const u = t - e.t0 - POUR_TIME * 0.6;
  if (u <= 0) return 0;
  const open = Math.min(1, u / 1.2);
  const close = Math.min(1, Math.max(0, (BLOOM_TIME - u) / 4));
  return Math.min(open, close);
}
