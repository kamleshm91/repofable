/*
 * Fruit (D-118): fruit trees in the yards and on the lawns, banana plants on the beach, and fruit the courier can pick that grows back.
 * Where every fruit hangs is pure and seeded on the tree's position, so the same town always bears the same crop. What has been picked
 * is plain module state, written outside React's render, like `watering` and `feeding`.
 */
import { hash32 } from "@/lib/layout/random";
import type { PropItem } from "./walk/propPlan";

export type FruitKind = "apple" | "mango" | "orange" | "pear" | "banana" | "coconut";

/** The four tree fruits, in the order a tree's hash picks from. */
export const TREE_FRUITS: readonly FruitKind[] = ["apple", "mango", "orange", "pear"];

/** The two fruiting models are built at real size (meters), REAL_SIZE times the kit units they were drawn in (nature.py's REAL_SIZE). */
export const REAL_SIZE = 2.6;
/** The fruit tree model's lower canopy (model units, y up): an ellipsoid the fruit hangs on. Kept in step with nature.py's FRUIT_C/A/V. */
export const FRUIT_CANOPY = { c: 1.55 * REAL_SIZE, a: 0.95 * REAL_SIZE, v: 0.78 * REAL_SIZE } as const;
/** Where the banana plant's bunch hangs (model units, y up; the model's stalk arcs out to +x). Kept in step with nature.py's banana(). */
export const BANANA_HANG = { x: 0.25 * REAL_SIZE, y: 1.47 * REAL_SIZE, z: 0 } as const;
/** The coconut palm's crown (model units, y up; the trunk leans out to +x). Kept in step with nature.py's PALM_TOP. */
export const PALM_TOP = { x: 0.55 * REAL_SIZE, y: 3.05 * REAL_SIZE, z: 0 } as const;
/** Coconuts in a palm's cluster, round under its crown. */
export const COCONUTS_PER_PALM = 5;

/** Fruit per tree, seconds until a picked fruit is back (it swells and ripens over the last RIPEN of them), and how long a pick flies to the hand. */
export const FRUIT_PER_TREE = 12;
export const REGROW_TIME = 90;
export const BANANA_REGROW = 150;
export const COCONUT_REGROW = 180;
export const RIPEN = 30;
export const PICK_FLIGHT = 0.45;

/** Ripe and unripe colours of each fruit. */
export const FRUIT_COLOR: Record<FruitKind, { ripe: string; raw: string }> = {
  apple: { ripe: "#D8352A", raw: "#8DBA3C" },
  mango: { ripe: "#F2A22C", raw: "#7FA83A" },
  orange: { ripe: "#F28A1E", raw: "#6FA23A" },
  pear: { ripe: "#C9CF4A", raw: "#7FAE3E" },
  banana: { ripe: "#F2D23A", raw: "#7DB040" },
  coconut: { ripe: "#8A5A32", raw: "#7FA23C" },
};

export const FRUIT_NAME: Record<FruitKind, string> = { apple: "an apple", mango: "a mango", orange: "an orange", pear: "a pear", banana: "the bananas", coconut: "a coconut" };

export interface FruitTree {
  id: string;
  kind: FruitKind;
  x: number;
  z: number;
  rotationY: number;
  scale: number;
}

export interface Fruit {
  id: string;
  kind: FruitKind;
  x: number;
  y: number;
  z: number;
  /** Its tree's turn, so a fruit faces the way it grew. */
  turn: number;
  /** World size factor (its tree's scale). */
  scale: number;
}

/** The fruit-bearing trees among a town's props: every fruit tree (its fruit picked by its position's hash), banana plant and coconut palm. */
export function fruitTrees(items: readonly PropItem[]): FruitTree[] {
  const out: FruitTree[] = [];
  for (const it of items) {
    if (it.asset !== "tree-fruit" && it.asset !== "tree-banana" && it.asset !== "tree-coconut") continue;
    const id = `${it.x.toFixed(2)}:${it.z.toFixed(2)}`;
    const kind = it.asset === "tree-banana" ? "banana" : it.asset === "tree-coconut" ? "coconut" : TREE_FRUITS[hash32(`fruit:${id}`) % TREE_FRUITS.length];
    out.push({ id, kind, x: it.x, z: it.z, rotationY: it.rotationY, scale: it.scale });
  }
  return out;
}

/** Model point (y up) to the world, turned and scaled with the tree (three.js rotation about Y). */
function toWorld(t: FruitTree, lx: number, ly: number, lz: number): { x: number; y: number; z: number } {
  const c = Math.cos(t.rotationY);
  const s = Math.sin(t.rotationY);
  return { x: t.x + (lx * c + lz * s) * t.scale, y: ly * t.scale, z: t.z + (-lx * s + lz * c) * t.scale };
}

/**
 * Where a tree's fruit hangs: round the lower half of the canopy, spread by the golden angle so no two bunch up, from just under the
 * widest part down to where the canopy curves in underneath (where a picker can reach). A banana plant has one bunch.
 */
export function fruitOf(t: FruitTree): Fruit[] {
  if (t.kind === "banana") {
    const p = toWorld(t, BANANA_HANG.x, BANANA_HANG.y, BANANA_HANG.z);
    return [{ id: `${t.id}#0`, kind: t.kind, ...p, turn: t.rotationY, scale: t.scale }];
  }
  if (t.kind === "coconut") {
    // A ring of coconuts tucked under the fronds, round the top of the trunk.
    const start = (hash32(`coco-turn:${t.id}`) % 628) / 100;
    return Array.from({ length: COCONUTS_PER_PALM }, (_, k) => {
      const a = start + (k / COCONUTS_PER_PALM) * Math.PI * 2;
      const r = 0.11 * REAL_SIZE;
      const p = toWorld(t, PALM_TOP.x + Math.cos(a) * r, PALM_TOP.y - (0.1 + (k % 2) * 0.07) * REAL_SIZE, PALM_TOP.z + Math.sin(a) * r);
      return { id: `${t.id}#${k}`, kind: t.kind, ...p, turn: a, scale: t.scale };
    });
  }
  const { c, a, v } = FRUIT_CANOPY;
  const start = (hash32(`fruit-turn:${t.id}`) % 628) / 100;
  const out: Fruit[] = [];
  for (let k = 0; k < FRUIT_PER_TREE; k++) {
    const th = start + k * 2.39996;
    // Elevation from -40 to -4 degrees: under the widest part, where the fruit shows against the leaves.
    const ph = -(0.07 + (0.63 * ((k * 5) % FRUIT_PER_TREE)) / (FRUIT_PER_TREE - 1));
    // On the surface, then a little out and down, so the fruit hangs from the leaves rather than sinking into them.
    const out1 = 1.04;
    const p = toWorld(t, a * Math.cos(ph) * Math.cos(th) * out1, c + v * Math.sin(ph) - 0.05 * REAL_SIZE, a * Math.cos(ph) * Math.sin(th) * out1);
    out.push({ id: `${t.id}#${k}`, kind: t.kind, ...p, turn: th, scale: t.scale });
  }
  return out;
}

const CELL = 24;

export interface FruitIndex {
  trees: FruitTree[];
  fruit: Fruit[];
  /** Grid cell to fruit indices. */
  cells: Map<string, number[]>;
  /** Grid cell to tree indices, for drawing only the trees near the courier. */
  treeCells: Map<string, number[]>;
}

/** Every fruit of a town, bucketed on a grid so the nearest one and the ones in view are cheap to find. */
export function indexFruit(items: readonly PropItem[]): FruitIndex {
  const trees = fruitTrees(items);
  const fruit: Fruit[] = [];
  const cells = new Map<string, number[]>();
  const treeCells = new Map<string, number[]>();
  const put = (m: Map<string, number[]>, x: number, z: number, i: number) => {
    const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    (m.get(k) ?? m.set(k, []).get(k)!).push(i);
  };
  trees.forEach((t, ti) => {
    put(treeCells, t.x, t.z, ti);
    for (const f of fruitOf(t)) {
      put(cells, f.x, f.z, fruit.length);
      fruit.push(f);
    }
  });
  return { trees, fruit, cells, treeCells };
}

export interface Picked {
  /** Clock time it was picked. */
  t0: number;
}

export const orchard = {
  index: { trees: [], fruit: [], cells: new Map(), treeCells: new Map() } as FruitIndex,
  picked: new Map<string, Picked>(),
  /** Fruit picked this session. */
  basket: 0,
  /** The fruit layer's clock at its last frame. */
  now: 0,
};

export const regrowOf = (kind: FruitKind): number => (kind === "banana" ? BANANA_REGROW : kind === "coconut" ? COCONUT_REGROW : REGROW_TIME);

/**
 * How grown a fruit is at time t: 1 ripe on the tree, 0 just picked; it stays gone for most of its regrow time, then swells and
 * ripens over the last RIPEN seconds.
 */
export function growthOf(f: Fruit, t: number, picked: ReadonlyMap<string, Picked> = orchard.picked): number {
  const p = picked.get(f.id);
  if (!p) return 1;
  const u = t - p.t0;
  const total = regrowOf(f.kind);
  if (u >= total) return 1;
  return Math.max(0, (u - (total - RIPEN)) / RIPEN);
}

/**
 * The nearest ripe fruit within `reach` (on the ground plane) of a point and no higher than `top`, or null. Coconuts are the exception
 * to `top`: high in a palm, they are shaken down rather than reached (D-120).
 */
export function nearestFruit(index: FruitIndex, x: number, z: number, reach: number, top: number, t: number, picked: ReadonlyMap<string, Picked> = orchard.picked): Fruit | null {
  let best: Fruit | null = null;
  let bd = Infinity;
  const cx = Math.floor(x / CELL);
  const cz = Math.floor(z / CELL);
  for (let i = cx - 1; i <= cx + 1; i++)
    for (let j = cz - 1; j <= cz + 1; j++)
      for (const k of index.cells.get(`${i},${j}`) ?? []) {
        const f = index.fruit[k];
        const d = Math.hypot(f.x - x, f.z - z);
        if (d < reach && d < bd && (f.y <= top || f.kind === "coconut") && growthOf(f, t, picked) >= 1) {
          bd = d;
          best = f;
        }
      }
  return best;
}

/** Picks a fruit; false when it is not there to pick (already picked and not grown back). */
export function pickFruit(f: Fruit, t: number, picked: Map<string, Picked> = orchard.picked): boolean {
  if (growthOf(f, t, picked) < 1) return false;
  picked.set(f.id, { t0: t });
  if (picked === orchard.picked) orchard.basket++;
  return true;
}

/** The fruit trees within `r` of a point, nearest first, at most `max` of them (the layer draws only these). */
export function treesNear(index: FruitIndex, x: number, z: number, r: number, max: number): FruitTree[] {
  const out: Array<{ t: FruitTree; d: number }> = [];
  const span = Math.ceil(r / CELL);
  const cx = Math.floor(x / CELL);
  const cz = Math.floor(z / CELL);
  for (let i = cx - span; i <= cx + span; i++)
    for (let j = cz - span; j <= cz + span; j++)
      for (const k of index.treeCells.get(`${i},${j}`) ?? []) {
        const t = index.trees[k];
        const d = Math.hypot(t.x - x, t.z - z);
        if (d < r) out.push({ t, d });
      }
  return out.sort((a, b) => a.d - b.d || (a.t.id < b.t.id ? -1 : 1)).slice(0, max).map((o) => o.t);
}
