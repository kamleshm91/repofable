import type { Vec2, VillagePlan } from "@/types";
import { groundHeight } from "./terrain";

/** Raw geometry arrays: pure, so ribbon and terrain construction is unit-tested; the world layer only wraps them in BufferGeometry. */
export interface MeshData {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
  /** Optional per-vertex color (rgb), same length as positions. */
  colors?: number[];
}

export const emptyMesh = (): MeshData => ({ positions: [], normals: [], uvs: [], indices: [] });

export function mergeMeshes(parts: readonly MeshData[]): MeshData {
  const out = emptyMesh();
  const withColor = parts.some((p) => p.colors);
  if (withColor) out.colors = [];
  for (const p of parts) {
    const base = out.positions.length / 3;
    out.positions.push(...p.positions);
    out.normals.push(...p.normals);
    out.uvs.push(...p.uvs);
    for (const i of p.indices) out.indices.push(i + base);
    if (withColor) out.colors!.push(...(p.colors ?? new Array<number>(p.positions.length).fill(1)));
  }
  return out;
}

export type HeightFn = (x: number, z: number) => number;
export const planHeight = (plan: VillagePlan): HeightFn => (x, z) => groundHeight(plan, x, z);

/** Points along a polyline at most `step` apart, with the arc length of each. */
export function resample(points: readonly Vec2[], step: number): Array<Vec2 & { s: number }> {
  const out: Array<Vec2 & { s: number }> = [];
  let s = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n, s: s + (len * k) / n });
    s += len;
  }
  return out;
}

export interface RibbonOptions {
  /** Ground height lookup; the ribbon follows it at `lift` meters above. */
  height: HeightFn;
  lift: number;
  /** Texture tile size in meters (uv = meters / tile). */
  tile: number;
  /** Tile size across the ribbon, when it should differ (an alpha fade across the width uses the full width). */
  tileU?: number;
  /** Offset of the ribbon's center line from the polyline, meters (positive = left of travel). */
  offset?: number;
  /** Constant height instead of following the ground (water, bridge decks). */
  flatY?: number;
  step?: number;
}

/** A flat strip of `width` meters along a polyline, conforming to the terrain. */
export function ribbon(points: readonly Vec2[], width: number, o: RibbonOptions): MeshData {
  const m = emptyMesh();
  const pts = resample(points, o.step ?? 2);
  if (pts.length < 2) return m;
  const hw = width / 2;
  const off = o.offset ?? 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b.x - a.x;
    let tz = b.z - a.z;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    const nx = -tz; // left of travel
    const nz = tx;
    for (const side of [-1, 1]) {
      const d = off + side * hw;
      const x = pts[i].x + nx * d;
      const z = pts[i].z + nz * d;
      m.positions.push(x, (o.flatY ?? o.height(x, z)) + o.lift, z);
      m.normals.push(0, 1, 0);
      m.uvs.push((side * hw + hw) / (o.tileU ?? o.tile), pts[i].s / o.tile);
    }
    if (i > 0) {
      const k = i * 2;
      // wound so the face points up (+y)
      m.indices.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  }
  return m;
}

/** A disc patch, used where streets meet to round the corners. */
export function disc(c: Vec2, r: number, o: { height: HeightFn; lift: number; tile: number; segments?: number }): MeshData {
  const m = emptyMesh();
  const n = o.segments ?? 24;
  m.positions.push(c.x, o.height(c.x, c.z) + o.lift, c.z);
  m.normals.push(0, 1, 0);
  m.uvs.push(c.x / o.tile, c.z / o.tile);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = c.x + Math.cos(a) * r;
    const z = c.z + Math.sin(a) * r;
    m.positions.push(x, o.height(x, z) + o.lift, z);
    m.normals.push(0, 1, 0);
    m.uvs.push(x / o.tile, z / o.tile);
  }
  for (let i = 0; i < n; i++) m.indices.push(0, 1 + ((i + 1) % n), 1 + i);
  return m;
}

/** Stone curb along both edges of a street: a raised top strip and the vertical face towards the carriageway. */
export function curbs(points: readonly Vec2[], carriageway: number, o: { height: HeightFn; lift: number; tile: number; raise: number }): MeshData {
  const parts: MeshData[] = [];
  const hw = carriageway / 2;
  for (const side of [-1, 1]) {
    parts.push(ribbon(points, 0.22, { height: o.height, lift: o.lift + o.raise, tile: o.tile, offset: side * (hw + 0.11) }));
    // the face: a vertical strip at offset hw, from lift to lift + raise
    const m = emptyMesh();
    const pts = resample(points, 2);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / l;
      const nz = (b.x - a.x) / l;
      const x = pts[i].x + nx * side * hw;
      const z = pts[i].z + nz * side * hw;
      const y = o.height(x, z) + o.lift;
      m.positions.push(x, y, z, x, y + o.raise, z);
      m.normals.push(-nx * side, 0, -nz * side, -nx * side, 0, -nz * side);
      m.uvs.push(pts[i].s / o.tile, 0, pts[i].s / o.tile, o.raise / o.tile);
      if (i > 0) {
        const k = i * 2;
        if (side > 0) m.indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
        else m.indices.push(k - 2, k, k - 1, k, k + 1, k - 1);
      }
    }
    parts.push(m);
  }
  return mergeMeshes(parts);
}

export interface TerrainMeshOptions {
  /** Vertex spacing in meters. */
  step: number;
  /** Rectangle to cover. */
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

/** The ground: a grid sampled from groundHeight, uv in meters / tile, vertex color = meadow tint with muddy river banks. */
export function terrainMesh(plan: VillagePlan, o: TerrainMeshOptions, tile = 6): MeshData {
  const nx = Math.ceil((o.maxX - o.minX) / o.step) + 1;
  const nz = Math.ceil((o.maxZ - o.minZ) / o.step) + 1;
  const m = emptyMesh();
  m.colors = [];
  const h = planHeight(plan);
  const heights = new Float32Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const x = o.minX + ix * o.step;
      const z = o.minZ + iz * o.step;
      const y = h(x, z);
      heights[iz * nx + ix] = y;
      m.positions.push(x, y, z);
      m.uvs.push(x / tile, z / tile);
      // low, slow patches of lighter and darker meadow; wet mud below the bank line
      const patch = 0.9 + 0.2 * (0.5 + 0.5 * Math.sin(x / 37 + Math.sin(z / 53) * 2) * Math.cos(z / 41 + Math.sin(x / 29)));
      const wet = Math.min(1, Math.max(0, (0.15 - y) / 0.9));
      m.colors.push(patch * (1 - 0.45 * wet), patch * (1 - 0.6 * wet), patch * (1 - 0.78 * wet));
    }
  }
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const l = heights[iz * nx + Math.max(0, ix - 1)];
      const r = heights[iz * nx + Math.min(nx - 1, ix + 1)];
      const u = heights[Math.max(0, iz - 1) * nx + ix];
      const d = heights[Math.min(nz - 1, iz + 1) * nx + ix];
      const gx = (r - l) / (2 * o.step);
      const gz = (d - u) / (2 * o.step);
      const len = Math.hypot(gx, 1, gz);
      m.normals.push(-gx / len, 1 / len, -gz / len);
    }
  }
  for (let iz = 0; iz < nz - 1; iz++) {
    for (let ix = 0; ix < nx - 1; ix++) {
      const a = iz * nx + ix;
      m.indices.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
    }
  }
  return m;
}

/** An axis-aligned box (rotated about Y) with uv in meters / tile, so stone textures keep their scale on every face. */
export function boxMesh(c: { x: number; y: number; z: number }, size: { x: number; y: number; z: number }, rotationY: number, tile: number): MeshData {
  const m = emptyMesh();
  const hx = size.x / 2;
  const hy = size.y / 2;
  const hz = size.z / 2;
  const s = Math.sin(rotationY);
  const co = Math.cos(rotationY);
  // [normal, u axis, v axis] per face, in local space
  const faces: Array<[[number, number, number], [number, number, number], [number, number, number], number, number]> = [
    [[0, 1, 0], [1, 0, 0], [0, 0, -1], size.x, size.z],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1], size.x, size.z],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0], size.x, size.y],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0], size.x, size.y],
    [[1, 0, 0], [0, 0, -1], [0, 1, 0], size.z, size.y],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0], size.z, size.y],
  ];
  for (const [n, u, v, su, sv] of faces) {
    const base = m.positions.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const lx = n[0] * hx + u[0] * a * (su / 2) + v[0] * b * (sv / 2);
      const ly = n[1] * hy + u[1] * a * (su / 2) + v[1] * b * (sv / 2);
      const lz = n[2] * hz + u[2] * a * (su / 2) + v[2] * b * (sv / 2);
      m.positions.push(c.x + lx * co + lz * s, c.y + ly, c.z - lx * s + lz * co);
      m.normals.push(n[0] * co + n[2] * s, n[1], -n[0] * s + n[2] * co);
      m.uvs.push(((a + 1) * su) / 2 / tile, ((b + 1) * sv) / 2 / tile);
    }
    m.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return m;
}
