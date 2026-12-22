import { PLAZA_MIN_RADIUS, hash32 } from "@/lib/layout";
import { clamp } from "@/lib/layout/random";
import type { LayoutModel } from "@/types";
import type { DecorPiece } from "./kit";
import { PALETTE } from "./palette";

/*
 * Trees, hedges, fences, lamps and market stalls. They are scenery for the town, but never random:
 * every position comes from a district's own rectangle and a hash of its path, so the same repo
 * always plants the same trees. Nothing is placed on a house, on a nested district, or on the plaza.
 * This lives in the world layer on purpose: the layout snapshots stay as they are (D-016).
 */

export interface DecorItem {
  piece: DecorPiece;
  x: number;
  z: number;
  rotationY: number;
  scale: [number, number, number];
  color: string;
}

/** Folder names that read as shared code get a well; docs and examples get flowerbeds; tests get pines. See art-direction section 9. */
export const SHARED_FOLDERS: ReadonlySet<string> = new Set(["utils", "util", "utilities", "shared", "common", "lib", "helpers", "core", "internal"]);
export const GARDEN_FOLDERS: ReadonlySet<string> = new Set(["docs", "doc", "documentation", "examples", "example", "samples"]);
export const TEST_FOLDERS: ReadonlySet<string> = new Set(["test", "tests", "spec", "specs", "__tests__", "e2e"]);
const lastSegment = (path: string) => (path.includes("/") ? path.slice(path.lastIndexOf("/") + 1) : path).toLowerCase();

const CELL = 24;
const WHITE = "#ffffff";
const unit = (seed: string) => (hash32(seed) % 10_000) / 10_000;

class Grid<T> {
  private cells = new Map<number, T[]>();
  private key(cx: number, cz: number) {
    return (cx + 32768) * 65536 + (cz + 32768);
  }
  add(item: T, x0: number, x1: number, z0: number, z1: number) {
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
      for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
        const k = this.key(cx, cz);
        const list = this.cells.get(k);
        if (list) list.push(item);
        else this.cells.set(k, [item]);
      }
    }
  }
  at(x: number, z: number): readonly T[] {
    return this.cells.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];
  }
}

export const PLAZA_MAX_RADIUS = 22;

/**
 * The market square's radius: the clear ground the layout left around the square (it guarantees at least
 * PLAZA_MIN_RADIUS), up to PLAZA_MAX_RADIUS, with half a unit to spare so stalls never touch a house.
 */
export function plazaRadius(layout: Pick<LayoutModel, "lots" | "landmarks">): number {
  const square = layout.landmarks.find((l) => l.kind === "square");
  if (!square) return PLAZA_MIN_RADIUS;
  let nearest = Infinity;
  for (const lot of layout.lots) {
    const dx = Math.max(Math.abs(square.x - lot.x) - lot.width / 2, 0);
    const dz = Math.max(Math.abs(square.z - lot.z) - lot.length / 2, 0);
    nearest = Math.min(nearest, Math.hypot(dx, dz));
  }
  return clamp(Math.floor((nearest - 0.5) * 2) / 2, PLAZA_MIN_RADIUS, PLAZA_MAX_RADIUS);
}

/** Plan the town's scenery. `budget` caps the count so a low tier stays light; lamps and stalls are kept first. */
export function planDecor(layout: Pick<LayoutModel, "lots" | "districts" | "landmarks">, budget: number): DecorItem[] {
  if (budget <= 0) return [];
  const square = layout.landmarks.find((l) => l.kind === "square");
  const market = plazaRadius(layout);
  const plaza = square ? { x: square.x, z: square.z, r: market + 1 } : null;

  const lots = new Grid<{ x: number; z: number; r: number }>();
  for (const lot of layout.lots) {
    const r = Math.hypot(lot.width, lot.length) / 2 + 1.2;
    lots.add({ x: lot.x, z: lot.z, r }, lot.x - r, lot.x + r, lot.z - r, lot.z + r);
  }
  const districts = [...layout.districts].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const rects = new Grid<(typeof districts)[number]>();
  for (const d of districts) rects.add(d, d.x - d.width / 2, d.x + d.width / 2, d.z - d.length / 2, d.z + d.length / 2);

  const free = (x: number, z: number, radius: number, level: number): boolean => {
    if (plaza && Math.hypot(x - plaza.x, z - plaza.z) < plaza.r + radius) return false;
    for (const l of lots.at(x, z)) if (Math.hypot(x - l.x, z - l.z) < l.r + radius) return false;
    for (const d of rects.at(x, z)) {
      if (d.level > level && Math.abs(x - d.x) < d.width / 2 + 0.5 && Math.abs(z - d.z) < d.length / 2 + 0.5) return false;
    }
    return true;
  };

  const props: DecorItem[] = [];
  const scenery: Array<{ rank: number; item: DecorItem }> = [];

  if (plaza) {
    const r = market;
    // The market square: a fountain in the middle, a ring of walkable promenade, and stalls pushed out to the rim with a gap on each
    // street axis so the roads run straight in. A small square (under 8) has no stalls at all: only a fountain and lamps.
    const fountain = Math.min(r * 0.4, 5);
    props.push({ piece: "fountain", x: plaza.x, z: plaza.z, rotationY: 0, scale: [fountain, fountain * 0.55, fountain], color: WHITE });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.14;
      props.push({ piece: "lamp", x: plaza.x + Math.cos(a) * (r - 0.3), z: plaza.z + Math.sin(a) * (r - 0.3), rotationY: 0, scale: [3, 3.2, 3], color: WHITE });
    }
    if (r >= 8) {
      // An orderly market: stalls evenly spaced on one ring, all facing the fountain, with a clear gap on each street axis so the roads run
      // straight in. Spacing follows the stall width, so a bigger square just gets more stalls, never crowded ones.
      const size = clamp(r * 0.17, 2.2, 3.6);
      const ringR = r * 0.8;
      const n = Math.max(6, Math.floor((2 * Math.PI * ringR) / (size * 2.2)));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.PI / n;
        // Skip the street mouths (the four axes), about 3.5 units either side.
        const axis = Math.abs(((a % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2));
        const off = Math.min(axis, Math.PI / 2 - axis) * ringR;
        if (off < 3.5 + size * 0.5) continue;
        const x = plaza.x + Math.cos(a) * ringR;
        const z = plaza.z + Math.sin(a) * ringR;
        // A stall's front (+z) faces the middle of the square.
        props.push({ piece: "stall", x, z, rotationY: Math.atan2(plaza.x - x, plaza.z - z), scale: [size, size * 0.8, size], color: WHITE });
      }
    }
  }

  /** The free spot nearest a district's middle that is also clear of what was already placed there. */
  const spotNear = (d: (typeof districts)[number], radius: number, taken: Array<[number, number]>): [number, number] | null => {
    const reach = Math.min(d.width, d.length) / 2 - 2;
    for (let ring = 0; ring <= reach; ring += 3) {
      const samples = ring === 0 ? 1 : Math.ceil((2 * Math.PI * ring) / 3);
      for (let k = 0; k < samples; k++) {
        const a = (k / samples) * Math.PI * 2 + hash32(`${d.path}#spot`) / 1e9;
        const x = d.x + Math.cos(a) * ring;
        const z = d.z + Math.sin(a) * ring;
        if (free(x, z, radius, d.level) && taken.every(([tx, tz]) => Math.hypot(x - tx, z - tz) > radius * 2 + 1)) return [x, z];
      }
    }
    return null;
  };

  for (const d of districts) {
    const name = lastSegment(d.path);
    const placed: Array<[number, number]> = [];
    if (SHARED_FOLDERS.has(name) && d.level > 0) {
      const spot = spotNear(d, 2.4, placed);
      if (spot) {
        placed.push(spot);
        props.push({ piece: "well", x: spot[0], z: spot[1], rotationY: unit(`${d.path}#well`) * 6.28, scale: [4.2, 3.6, 4.2], color: WHITE });
      }
    }
    if (GARDEN_FOLDERS.has(name) && d.level > 0) {
      for (let i = 0; i < 3; i++) {
        const spot = spotNear(d, 1.8, placed);
        if (!spot) break;
        placed.push(spot);
        props.push({ piece: "flowerbed", x: spot[0], z: spot[1], rotationY: unit(`${d.path}#bed${i}`) * 3.14, scale: [3.4, 1.6, 3.4], color: WHITE });
      }
    }
    const inset = Math.min(2.6, Math.min(d.width, d.length) / 4);
    const x0 = d.x - d.width / 2 + inset;
    const x1 = d.x + d.width / 2 - inset;
    const z0 = d.z - d.length / 2 + inset;
    const z1 = d.z + d.length / 2 - inset;
    if (x1 <= x0 || z1 <= z0) continue;
    const edges: Array<[number, number, number, number]> = [
      [x0, z0, x1, z0],
      [x1, z0, x1, z1],
      [x1, z1, x0, z1],
      [x0, z1, x0, z0],
    ];
    const pinesOnly = TEST_FOLDERS.has(name);
    // Scenery comes in groves, a few per district edge instead of a tree every few steps: one big tree with hedge
    // bushes beside it, a hedge row with a fence run, or a pair of big pines. Every grove is seeded by its district and edge.
    edges.forEach(([ax, az, bx, bz], e) => {
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 14) return;
      const ux = (bx - ax) / len;
      const uz = (bz - az) / len;
      const count = Math.max(1, Math.round(len / 44));
      for (let g = 0; g < count; g++) {
        const id = `${d.path}#${e}.${g}`;
        const t = (g + 0.5 + (unit(`${id}#j`) - 0.5) * 0.4) / count;
        const cx = ax + (bx - ax) * t;
        const cz = az + (bz - az) * t;
        const roll = unit(id);
        const rank = hash32(id);
        const turn = unit(`${id}#r`) * 6.28;
        // Returns whether the item found room. A grove's companions are only planted if its main item did, so nothing stands alone.
        const add = (item: DecorItem, radius: number): boolean => {
          if (!free(item.x, item.z, radius, d.level)) return false;
          scenery.push({ rank, item });
          return true;
        };
        const big = 1.5 + unit(`${id}#s`) * 0.6;
        const foliage = PALETTE.foliage[hash32(`${id}#c`) % PALETTE.foliage.length];
        const pine = (dx: number, size: number): DecorItem => ({ piece: "tree_pine", x: cx + ux * dx, z: cz + uz * dx, rotationY: turn, scale: [3 * size, 5.6 * size, 3 * size], color: PALETTE.foliage[3] });
        const bush = (dx: number, size = 1): DecorItem => ({ piece: "bush", x: cx + ux * dx, z: cz + uz * dx, rotationY: turn + dx, scale: [2.6 * size, 2 * size, 2.6 * size], color: foliage });
        if (pinesOnly || roll >= 0.8) {
          if (add(pine(-2.2, big * 0.9), 2.2)) {
            add(pine(2.4, big * 0.8), 2);
            if (!pinesOnly) add(bush(0, 1.1), 1.4);
          }
        } else if (roll < 0.55) {
          // A copse: a large round tree between two hedge bushes.
          if (add({ piece: "tree_round", x: cx, z: cz, rotationY: turn, scale: [3.6 * big, 4.2 * big, 3.6 * big], color: foliage }, (3.6 * big) / 2)) {
            add(bush(-4.4 * big * 0.6), 1.3);
            add(bush(4.4 * big * 0.6), 1.3);
          }
        } else {
          // A hedge row with a fence run beside it.
          if (add(bush(0, 1.3), 1.3)) {
            add(bush(-2.4, 1.3), 1.3);
            add(bush(2.4, 1.3), 1.3);
            for (const side of [-1, 1]) {
              const fx = cx + ux * side * 6.4;
              const fz = cz + uz * side * 6.4;
              add({ piece: "fence", x: fx, z: fz, rotationY: Math.atan2(-(bz - az), bx - ax), scale: [4, 1.6, 1], color: WHITE }, 2);
            }
          }
        }
      }
    });
  }

  // Thin the trees by a stable hash rank, so a smaller budget is always a subset of a bigger one.
  scenery.sort((a, b) => a.rank - b.rank);
  const room = Math.max(0, budget - props.length);
  return [...props.slice(0, budget), ...scenery.slice(0, room).map((s) => s.item)];
}
