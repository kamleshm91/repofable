import { GRID_CELL } from "../scale/bible";
import type { Obb, Pt } from "../audit/geometry";
import { obbCorners, pointObbDistance, pointSegment } from "../audit/geometry";

/** What a cell is used for. Higher numbers never overwrite lower ones when marking terrain. */
export const Cell = { Free: 0, Water: 1, Road: 2, Yard: 3, Building: 4, Prop: 5 } as const;
export type CellKind = (typeof Cell)[keyof typeof Cell];

/** A 0.5 m occupancy grid. The planner marks every step here and every later step asks it first. */
export class OccupancyGrid {
  readonly nx: number;
  readonly nz: number;
  private data: Uint8Array;
  constructor(
    readonly minX: number,
    readonly minZ: number,
    maxX: number,
    maxZ: number,
    readonly cell = GRID_CELL,
  ) {
    this.nx = Math.ceil((maxX - minX) / cell) + 1;
    this.nz = Math.ceil((maxZ - minZ) / cell) + 1;
    this.data = new Uint8Array(this.nx * this.nz);
  }
  private idx(ix: number, iz: number) {
    return iz * this.nx + ix;
  }
  inside(x: number, z: number): boolean {
    const ix = Math.floor((x - this.minX) / this.cell);
    const iz = Math.floor((z - this.minZ) / this.cell);
    return ix >= 0 && iz >= 0 && ix < this.nx && iz < this.nz;
  }
  at(x: number, z: number): CellKind {
    const ix = Math.floor((x - this.minX) / this.cell);
    const iz = Math.floor((z - this.minZ) / this.cell);
    if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) return Cell.Free;
    return this.data[this.idx(ix, iz)] as CellKind;
  }
  /** Calls `fn` for each cell whose center passes `test`, within a bounding box. */
  private scan(x0: number, z0: number, x1: number, z1: number, test: (p: Pt) => boolean, fn: (i: number) => void) {
    const ix0 = Math.max(0, Math.floor((x0 - this.minX) / this.cell));
    const ix1 = Math.min(this.nx - 1, Math.floor((x1 - this.minX) / this.cell));
    const iz0 = Math.max(0, Math.floor((z0 - this.minZ) / this.cell));
    const iz1 = Math.min(this.nz - 1, Math.floor((z1 - this.minZ) / this.cell));
    for (let iz = iz0; iz <= iz1; iz++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        if (test({ x: this.minX + (ix + 0.5) * this.cell, z: this.minZ + (iz + 0.5) * this.cell })) fn(this.idx(ix, iz));
      }
    }
  }
  private obbBox(o: Obb, grow: number) {
    const c = obbCorners(o);
    const xs = c.map((p) => p.x);
    const zs = c.map((p) => p.z);
    return [Math.min(...xs) - grow, Math.min(...zs) - grow, Math.max(...xs) + grow, Math.max(...zs) + grow] as const;
  }
  markObb(o: Obb, kind: CellKind, grow = 0): void {
    const [x0, z0, x1, z1] = this.obbBox(o, grow);
    this.scan(x0, z0, x1, z1, (p) => pointObbDistance(o, p) <= grow, (i) => (this.data[i] = Math.max(this.data[i], kind)));
  }
  /** Disc queries never go below 0.4 m, so a small post always covers at least one cell center. */
  private reach(r: number): number {
    return Math.max(r, this.cell * 0.8);
  }
  markDisc(c: Pt, r0: number, kind: CellKind): void {
    const r = this.reach(r0);
    this.scan(c.x - r, c.z - r, c.x + r, c.z + r, (p) => Math.hypot(p.x - c.x, p.z - c.z) <= r, (i) => (this.data[i] = Math.max(this.data[i], kind)));
  }
  markSegment(a: Pt, b: Pt, halfWidth: number, kind: CellKind): void {
    this.scan(Math.min(a.x, b.x) - halfWidth, Math.min(a.z, b.z) - halfWidth, Math.max(a.x, b.x) + halfWidth, Math.max(a.z, b.z) + halfWidth, (p) => pointSegment(p, a, b).dist <= halfWidth, (i) => (this.data[i] = Math.max(this.data[i], kind)));
  }
  markPolyline(pts: readonly Pt[], halfWidth: number, kind: CellKind): void {
    for (let i = 1; i < pts.length; i++) this.markSegment(pts[i - 1], pts[i], halfWidth, kind);
  }
  /** True when no cell touched by the rectangle (grown by `grow`) holds one of `kinds`. */
  obbFree(o: Obb, kinds: readonly CellKind[], grow = 0): boolean {
    const [x0, z0, x1, z1] = this.obbBox(o, grow);
    let free = true;
    this.scan(x0, z0, x1, z1, (p) => pointObbDistance(o, p) <= grow, (i) => {
      if (kinds.includes(this.data[i] as CellKind)) free = false;
    });
    return free;
  }
  discFree(c: Pt, r0: number, kinds: readonly CellKind[]): boolean {
    const r = this.reach(r0);
    let free = true;
    this.scan(c.x - r, c.z - r, c.x + r, c.z + r, (p) => Math.hypot(p.x - c.x, p.z - c.z) <= r, (i) => {
      if (kinds.includes(this.data[i] as CellKind)) free = false;
    });
    return free;
  }
  count(kind: CellKind): number {
    let n = 0;
    for (const v of this.data) if (v === kind) n++;
    return n;
  }
}
