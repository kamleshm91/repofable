import { KINDS, type ParkedSpec } from "@/lib/vehicles";
import type { CollisionWorld, Footprint } from "../../stream/collision";

/**
 * What the courier bumps into of the parked vehicles (D-105). Bays fill and empty as townspeople borrow vehicles and park them again, and
 * as the courier takes one, so these boxes are live: a vehicle that drove off leaves no invisible wall, one that pulled in is solid.
 * Module state, like `ride`: written by the traffic, read by the walk collision through `withParked`.
 */
const CELL = 32;
const boxes = new Map<string, Footprint>();
const grid = new Map<number, Set<string>>();
const key = (i: number, j: number) => i * 73856093 + j * 19349663;

/** The box a parked vehicle blocks with: a little smaller than the vehicle, so walking past a cart's corner does not snag. */
export function parkedFootprint(p: Pick<ParkedSpec, "kind" | "x" | "z" | "rotationY">): Footprint {
  return { x: p.x, z: p.z, hw: KINDS[p.kind].halfWidth * 0.8, hd: (KINDS[p.kind].length / 2) * 0.8, rotationY: p.rotationY, kind: "fence" };
}

function cells(f: Footprint, each: (k: number) => void) {
  const r = Math.hypot(f.hw, f.hd);
  for (let i = Math.floor((f.x - r) / CELL); i <= Math.floor((f.x + r) / CELL); i++) for (let j = Math.floor((f.z - r) / CELL); j <= Math.floor((f.z + r) / CELL); j++) each(key(i, j));
}

export const parkedBoxes = {
  /** Starts over with a town's parked vehicles. */
  reset(parked: readonly ParkedSpec[]) {
    boxes.clear();
    grid.clear();
    for (const p of parked) this.put(p.id, parkedFootprint(p));
  },
  put(id: string, f: Footprint) {
    this.remove(id);
    boxes.set(id, f);
    cells(f, (k) => (grid.get(k) ?? grid.set(k, new Set()).get(k)!).add(id));
  },
  remove(id: string) {
    const f = boxes.get(id);
    if (!f) return;
    boxes.delete(id);
    cells(f, (k) => grid.get(k)?.delete(id));
  },
  near(x: number, z: number, r: number): Footprint[] {
    const out = new Set<Footprint>();
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (const id of grid.get(key(i, j)) ?? []) out.add(boxes.get(id)!);
    return [...out];
  },
  get count() {
    return boxes.size;
  },
};

/** A collision world plus the live parked vehicles. */
export function withParked(world: CollisionWorld): CollisionWorld {
  return {
    get count() {
      return world.count + parkedBoxes.count;
    },
    near: (x, z, r) => {
      const parked = parkedBoxes.near(x, z, r);
      return parked.length ? [...world.near(x, z, r), ...parked] : world.near(x, z, r);
    },
  };
}
