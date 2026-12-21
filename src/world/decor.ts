import { PLAZA_MIN_RADIUS, hash32 } from "@/lib/layout";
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

/** Plan the town's scenery. `budget` caps the count so a low tier stays light; lamps and stalls are kept first. */
export function planDecor(layout: Pick<LayoutModel, "lots" | "districts" | "landmarks">, budget: number): DecorItem[] {
  if (budget <= 0) return [];
  const square = layout.landmarks.find((l) => l.kind === "square");
  const plaza = square ? { x: square.x, z: square.z, r: PLAZA_MIN_RADIUS + 1 } : null;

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
    const r = PLAZA_MIN_RADIUS;
    // The square's fountain: the town's meeting place, always there.
    props.push({ piece: "fountain", x: plaza.x, z: plaza.z, rotationY: 0, scale: [r * 0.9, r * 0.5, r * 0.9], color: WHITE });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      props.push({ piece: "lamp", x: plaza.x + Math.cos(a) * (r + 0.6), z: plaza.z + Math.sin(a) * (r + 0.6), rotationY: 0, scale: [3, 3.2, 3], color: WHITE });
    }
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * Math.PI * 2;
      const x = plaza.x + Math.cos(a) * r * 0.55;
      const z = plaza.z + Math.sin(a) * r * 0.55;
      // A stall's front (+z) faces the middle of the square.
      props.push({ piece: "stall", x, z, rotationY: Math.atan2(plaza.x - x, plaza.z - z), scale: [4.2, 3.4, 4.2], color: WHITE });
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
    edges.forEach(([ax, az, bx, bz], e) => {
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.floor(len / 8);
      for (let i = 0; i <= steps; i++) {
        const id = `${d.path}#${e}.${i}`;
        const t = steps === 0 ? 0.5 : (i + (unit(`${id}#j`) - 0.5) * 0.5) / steps;
        const x = ax + (bx - ax) * Math.min(1, Math.max(0, t));
        const z = az + (bz - az) * Math.min(1, Math.max(0, t));
        const roll = unit(id);
        const size = 0.8 + unit(`${id}#s`) * 0.6;
        const color = PALETTE.foliage[hash32(`${id}#c`) % PALETTE.foliage.length];
        let item: DecorItem;
        const pinesOnly = TEST_FOLDERS.has(name);
        if (pinesOnly || (roll >= 0.45 && roll < 0.65)) item = { piece: "tree_pine", x, z, rotationY: unit(`${id}#r`) * 6.28, scale: [3 * size, 5.6 * size, 3 * size], color: PALETTE.foliage[3] };
        else if (roll < 0.45) item = { piece: "tree_round", x, z, rotationY: unit(`${id}#r`) * 6.28, scale: [3.6 * size, 4.2 * size, 3.6 * size], color };
        else if (roll < 0.9) item = { piece: "bush", x, z, rotationY: unit(`${id}#r`) * 6.28, scale: [2.4 * size, 1.9 * size, 2.4 * size], color };
        else item = { piece: "fence", x, z, rotationY: Math.atan2(-(bz - az), bx - ax), scale: [4, 1.6, 1], color: WHITE };
        if (free(x, z, item.piece === "fence" ? 2 : item.scale[0] / 2, d.level)) scenery.push({ rank: hash32(id), item });
      }
    });
    // A lamp post at the corners of the larger districts.
    if (d.level <= 2) {
      for (const [x, z] of [
        [x0, z0],
        [x1, z1],
      ] as const) {
        if (free(x, z, 1.5, d.level)) props.push({ piece: "lamp", x, z, rotationY: 0, scale: [3, 3.2, 3], color: WHITE });
      }
    }
  }

  // Thin the trees by a stable hash rank, so a smaller budget is always a subset of a bigger one.
  scenery.sort((a, b) => a.rank - b.rank);
  const room = Math.max(0, budget - props.length);
  return [...props.slice(0, budget), ...scenery.slice(0, room).map((s) => s.item)];
}
