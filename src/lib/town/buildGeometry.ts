import { hash32, mulberry32, round3 } from "../layout/random";
import type { TownBuilding, TownPlan } from "./types";

/*
 * Procedural houses for the look-dev town (D-060). Pure: arrays in, arrays out. Walls, roofs, trim and glass are separate meshes
 * so each gets its own material. Geometry is slightly crooked (seeded), roofs have thick edges and overhang, chimneys stand ON the roof
 * (their base is sunk into the roof plane), windows carry a per-window switch-on hour for the lit-window schedule.
 */

export interface Mesh {
  pos: number[];
  nor: number[];
  uv: number[];
  col: number[];
  /** Height above the building's ground, for the dirt gradient. */
  h: number[];
  /** Per-vertex scalar for glass: the hour fraction at which this window switches on (0..1). */
  glow: number[];
  idx: number[];
}
export const newMesh = (): Mesh => ({ pos: [], nor: [], uv: [], col: [], h: [], glow: [], idx: [] });

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** World transform of one building: yaw, translation, plus a seeded lean. */
interface Frame {
  x: number;
  y: number;
  z: number;
  s: number;
  c: number;
  lean: number;
}
const toWorld = (f: Frame, p: V3): V3 => {
  // lean about the local z axis, proportional to height, then yaw (local +z maps to (sin, cos)) and translate
  const lx = p[0] + f.lean * p[1];
  return [f.x + lx * f.c + p[2] * f.s, f.y + p[1], f.z - lx * f.s + p[2] * f.c];
};

/** A quad a,b,c,d (counter-clockwise seen from the front) with uv in meters. `groundH` gives the dirt-gradient height. */
function quad(m: Mesh, f: Frame, a: V3, b: V3, c: V3, d: V3, color: [number, number, number], uvScale = 1, glow = 0, h0?: number) {
  const A = toWorld(f, a);
  const B = toWorld(f, b);
  const C = toWorld(f, c);
  const D = toWorld(f, d);
  const n = norm(cross(sub(B, A), sub(D, A)));
  const base = m.pos.length / 3;
  const du = Math.hypot(...sub(B, A)) * uvScale;
  const dv = Math.hypot(...sub(D, A)) * uvScale;
  const hh = (p: V3) => (h0 === undefined ? p[1] - f.y : p[1] - f.y - 0 * h0);
  for (const [p, u, v] of [[A, 0, 0], [B, du, 0], [C, du, dv], [D, 0, dv]] as Array<[V3, number, number]>) {
    m.pos.push(round3(p[0]), round3(p[1]), round3(p[2]));
    m.nor.push(round3(n[0]), round3(n[1]), round3(n[2]));
    m.uv.push(round3(u), round3(v));
    m.col.push(color[0], color[1], color[2]);
    m.h.push(round3(hh(p)));
    m.glow.push(glow);
  }
  m.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** An axis-aligned (in the building frame) box from min to max corner; all six faces. */
function box(m: Mesh, f: Frame, lo: V3, hi: V3, color: [number, number, number], uvScale = 1) {
  const [x0, y0, z0] = lo;
  const [x1, y1, z1] = hi;
  quad(m, f, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color, uvScale); // +z front
  quad(m, f, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color, uvScale); // -z back
  quad(m, f, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color, uvScale); // +x
  quad(m, f, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color, uvScale); // -x
  quad(m, f, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], color, uvScale); // top
  quad(m, f, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color, uvScale); // bottom
}

const hexRgb = (h: string): [number, number, number] => {
  const to = (s: string) => Math.pow(parseInt(s, 16) / 255, 2.2); // vertex colours are linear
  return [to(h.slice(1, 3)), to(h.slice(3, 5)), to(h.slice(5, 7))];
};

/** Stucco in terracotta, ochre, pink, turquoise and mint, with contrasting shutters. District decides the shutter family. */
export const STUCCO = ["#d98f66", "#e2b66e", "#e8a3ac", "#74c4c0", "#a9dab7", "#f0dcb4", "#e07f5f"] as const;
export const SHUTTER = ["#2f7f86", "#a83a5c", "#3b6fb5", "#e8b43c", "#5a9a52", "#7a4aa0"] as const;
export const ROOF = ["#b8553a", "#c4643e", "#a84a35", "#c9744a"] as const;

export interface BuiltTown {
  walls: Mesh;
  roofs: Mesh;
  trim: Mesh;
  glass: Mesh;
  /** Number of windows and chimneys (for stats and tests). */
  windows: number;
  chimneys: Array<{ id: string; baseY: number; roofY: number; topY: number }>;
}

/** Roof height above the eaves at horizontal distance `d` from the ridge line, for a gable of half depth `half` and pitch `tan`. */
export const roofRise = (half: number, d: number, tan: number) => (half - Math.abs(d)) * tan;

export function buildHouse(b: TownBuilding, groundY: number, out: BuiltTown, shutterIdx: number): void {
  const rng = mulberry32(hash32(`house:${b.id}`));
  const f: Frame = { x: b.x, y: groundY, z: b.z, s: Math.sin(b.rotationY), c: Math.cos(b.rotationY), lean: (rng() - 0.5) * 0.02 };
  const wallH = Math.max(3, b.height * 0.62 > 3 ? b.height * 0.62 : b.height - 1.5);
  const hw = b.w / 2;
  const hl = b.l / 2;
  const wall = hexRgb(STUCCO[Math.floor(rng() * STUCCO.length)]);
  const shutter = hexRgb(SHUTTER[(shutterIdx + Math.floor(rng() * 2)) % SHUTTER.length]);
  const roofC = hexRgb(ROOF[Math.floor(rng() * ROOF.length)]);
  const trimC = hexRgb("#f4ead6");
  const wood = hexRgb("#6b4226");

  // walls on a plinth (the plinth is a little wider and darker; the shader adds the dirt gradient on top)
  box(out.walls, f, [-hw, -0.4, -hl], [hw, wallH, hl], wall, 1 / 3);
  box(out.trim, f, [-hw - 0.08, -0.4, -hl - 0.08], [hw + 0.08, 0.35, hl + 0.08], hexRgb("#b9a58a"), 1 / 3);
  box(out.trim, f, [-hw - 0.12, wallH - 0.25, -hl - 0.12], [hw + 0.12, wallH, hl + 0.12], trimC, 1 / 3); // cornice

  // ridge runs along the longer side
  const ridgeAlongX = b.w >= b.l;
  const half = (ridgeAlongX ? hl : hw) + 0.5; // roof half depth including the eave overhang
  const tan = Math.tan(((30 + rng() * 8) * Math.PI) / 180);
  const run = ridgeAlongX ? hw : hl; // ridge half length
  const over = 0.35;
  const T = 0.2; // roof slab thickness: the thick edge
  const jit = () => (rng() - 0.5) * 0.08;
  const ridgeY = wallH + half * tan;
  const slab = (sign: 1 | -1) => {
    // top surface of one slope: from the eave (outer, y = wallH - small droop) up to the ridge
    const e0 = -run - over;
    const e1 = run + over;
    const P = (along: number, across: number, y: number): V3 => (ridgeAlongX ? [along, y, across] : [across, y, along]);
    const eaveY = wallH - 0.1 + jit();
    const a = P(e0, sign * half, eaveY);
    const bq = P(e1, sign * half, eaveY + jit());
    const c = P(e1, 0, ridgeY + 0.05);
    const d = P(e0, 0, ridgeY + 0.05);
    // up-facing order: counter-clockwise seen from above
    const top: Array<V3> = sign === 1 ? [bq, a, d, c] : [a, bq, c, d];
    quad(out.roofs, f, top[0], top[1], top[2], top[3], roofC, 1 / 2);
    // underside, eave edge and the two gable edges give the slab its thickness
    const dn = (p: V3): V3 => [p[0], p[1] - T, p[2]];
    quad(out.roofs, f, dn(top[1]), dn(top[0]), dn(top[3]), dn(top[2]), hexRgb("#7a3a2a"), 1 / 2);
    quad(out.roofs, f, dn(top[1]), top[1], top[0], dn(top[0]), trimC, 1 / 2);
    quad(out.roofs, f, dn(top[0]), top[0], top[3], dn(top[3]), trimC, 1 / 2);
    quad(out.roofs, f, dn(top[2]), top[2], top[1], dn(top[1]), trimC, 1 / 2);
    return { a, bq };
  };
  slab(1);
  slab(-1);
  // gable fill under the slopes so no sky shows through the ends
  const gx = (ridgeAlongX ? [-hw, hw] : [-hl, hl]) as [number, number];
  for (const end of gx) {
    const sgn = end > 0 ? 1 : -1;
    const P = (along: number, across: number, y: number): V3 => (ridgeAlongX ? [along, y, across] : [across, y, along]);
    const lo = P(end, -(ridgeAlongX ? hl : hw), wallH);
    const hi = P(end, ridgeAlongX ? hl : hw, wallH);
    const top = P(end, 0, wallH + (ridgeAlongX ? hl : hw) * tan);
    const flip = (sgn > 0) === ridgeAlongX;
    if (flip) tri(out.walls, f, hi, lo, top, wall);
    else tri(out.walls, f, lo, hi, top, wall);
  }

  // door on the +z wall: dark wood in a pale frame, two steps; shutters and glass for the windows
  const doorH = 2.2;
  box(out.trim, f, [-0.62, 0, hl - 0.02], [0.62, doorH + 0.15, hl + 0.1], trimC, 1);
  box(out.trim, f, [-0.5, 0, hl + 0.08], [0.5, doorH, hl + 0.14], wood, 1);
  box(out.trim, f, [-1.0, -0.4, hl + 0.1], [1.0, -0.2, hl + 0.7], hexRgb("#c9bba2"), 1 / 2);
  box(out.trim, f, [-0.8, -0.2, hl + 0.7], [0.8, -0.0, hl + 1.1], hexRgb("#c9bba2"), 1 / 2);

  const storeys = Math.max(1, Math.min(3, b.storeys));
  const floorH = wallH / storeys;
  let windows = 0;
  const window = (u: number, y: number, wallZ: number, nx: number, nz: number) => {
    // a window on the wall whose outward normal is (nx, nz): frame, glass, shutters
    const ww = 0.85;
    const wh = 1.25;
    const along: V3 = [nz !== 0 ? 1 : 0, 0, nx !== 0 ? 1 : 0];
    const ox = nx * wallZ;
    const oz = nz * wallZ;
    const P = (du: number, dy: number, dn: number): V3 => [ox + along[0] * (u + du) + nx * dn, y + dy, oz + along[2] * (u + du) + nz * dn];
    const glow = rng();
    // glass quad (recessed by a frame that stands proud of the wall)
    const flip = nx + nz > 0;
    const g: Array<V3> = [P(-ww / 2, 0, 0.02), P(ww / 2, 0, 0.02), P(ww / 2, wh, 0.02), P(-ww / 2, wh, 0.02)];
    if (flip === (nz !== 0)) quad(out.glass, f, g[0], g[1], g[2], g[3], [1, 1, 1], 1, glow);
    else quad(out.glass, f, g[1], g[0], g[3], g[2], [1, 1, 1], 1, glow);
    for (const [du0, dy0, du1, dy1] of [[-ww / 2 - 0.1, -0.1, ww / 2 + 0.1, 0], [-ww / 2 - 0.1, wh, ww / 2 + 0.1, wh + 0.1], [-ww / 2 - 0.1, 0, -ww / 2, wh], [ww / 2, 0, ww / 2 + 0.1, wh]]) {
      const lo = P(du0, dy0, 0);
      const hi = P(du1, dy1, 0.1);
      box(out.trim, f, [Math.min(lo[0], hi[0]), Math.min(lo[1], hi[1]), Math.min(lo[2], hi[2])], [Math.max(lo[0], hi[0]), Math.max(lo[1], hi[1]), Math.max(lo[2], hi[2])], trimC, 1);
    }
    for (const s of [-1, 1]) {
      const lo = P(s * (ww / 2 + 0.1) + (s > 0 ? 0 : -0.4), 0, 0);
      const hi = P(s * (ww / 2 + 0.1) + (s > 0 ? 0.4 : 0), wh, 0.07);
      box(out.trim, f, [Math.min(lo[0], hi[0]), Math.min(lo[1], hi[1]), Math.min(lo[2], hi[2])], [Math.max(lo[0], hi[0]), Math.max(lo[1], hi[1]), Math.max(lo[2], hi[2])], shutter, 1);
    }
    windows++;
  };
  for (let s = 0; s < storeys; s++) {
    const y = s * floorH + 0.9 + (s === 0 ? 0.2 : 0);
    const nFront = Math.max(1, Math.floor(b.w / 3.2));
    for (let k = 0; k < nFront; k++) {
      const u = -hw + ((k + 0.5) * b.w) / nFront;
      if (s === 0 && Math.abs(u) < 1.6) continue; // the door
      window(u, y, hl, 0, 1);
    }
    const nBack = Math.max(1, Math.floor(b.w / 3.6));
    for (let k = 0; k < nBack; k++) window(-hw + ((k + 0.5) * b.w) / nBack, y, hl, 0, -1);
    const nSide = Math.max(1, Math.floor(b.l / 4));
    for (let k = 0; k < nSide; k++) {
      const u = -hl + ((k + 0.5) * b.l) / nSide;
      window(u, y, hw, 1, 0);
      window(u, y, hw, -1, 0);
    }
  }

  // chimney attached to the roof: the base is sunk 0.5 m below the roof surface under its lowest corner, so it cannot float or stand beside the house
  if (rng() < 0.75) {
    const cw = 0.7;
    const along = (rng() - 0.5) * 2 * Math.max(0, run - 1.2);
    const across = (rng() < 0.5 ? -1 : 1) * Math.min(0.9, half * 0.25);
    // roof surface y at across offset d: eaves at wallH - 0.1 (+- jitter), ridge at ridgeY; linear in between
    const roofY = (d: number) => wallH - 0.1 + ((half - Math.abs(d)) / half) * (ridgeY - (wallH - 0.1));
    const lowY = Math.min(roofY(across - cw / 2), roofY(across + cw / 2)) - 0.5;
    const topY = ridgeY + 1.2;
    const lo: V3 = ridgeAlongX ? [along - cw / 2, lowY, across - cw / 2] : [across - cw / 2, lowY, along - cw / 2];
    const hi: V3 = ridgeAlongX ? [along + cw / 2, topY, across + cw / 2] : [across + cw / 2, topY, along + cw / 2];
    box(out.walls, f, lo, hi, hexRgb("#a8644a"), 1 / 2);
    box(out.trim, f, [lo[0] - 0.08, topY - 0.12, lo[2] - 0.08], [hi[0] + 0.08, topY + 0.06, hi[2] + 0.08], hexRgb("#6e4a3a"), 1);
    out.chimneys.push({ id: b.id, baseY: groundY + lowY, roofY: groundY + roofY(across), topY: groundY + topY });
  }
  out.windows += windows;
}

function tri(m: Mesh, f: Frame, a: V3, b: V3, c: V3, color: [number, number, number]) {
  const A = toWorld(f, a);
  const B = toWorld(f, b);
  const C = toWorld(f, c);
  const n = norm(cross(sub(B, A), sub(C, A)));
  const base = m.pos.length / 3;
  for (const [p] of [[A], [B], [C]] as Array<[V3]>) {
    m.pos.push(round3(p[0]), round3(p[1]), round3(p[2]));
    m.nor.push(round3(n[0]), round3(n[1]), round3(n[2]));
    m.uv.push(round3(p[0] / 3), round3(p[1] / 3));
    m.col.push(...color);
    m.h.push(round3(p[1] - f.y));
    m.glow.push(0);
  }
  m.idx.push(base, base + 1, base + 2);
}

/** All houses of a plan. `groundAt` is the stamped terrain height, so every house stands on its flat pad. */
export function buildTown(plan: TownPlan, groundAt: (x: number, z: number) => number): BuiltTown {
  const out: BuiltTown = { walls: newMesh(), roofs: newMesh(), trim: newMesh(), glass: newMesh(), windows: 0, chimneys: [] };
  const districtIdx = new Map<string, number>();
  for (const b of plan.buildings) {
    if (!districtIdx.has(b.district)) districtIdx.set(b.district, hash32(b.district) % 6);
    buildHouse(b, groundAt(b.x, b.z), out, districtIdx.get(b.district)!);
    if (b.cls === "town_hall") buildTower(b, groundAt(b.x, b.z), out);
  }
  return out;
}

/** The bell tower for the town hall: a tall shaft with a belfry and a glazed-tile pyramid roof in colour bands. Always the tallest thing on the hill. */
export function buildTower(b: TownBuilding, groundY: number, out: BuiltTown): void {
  const f: Frame = { x: b.x, y: groundY, z: b.z, s: Math.sin(b.rotationY), c: Math.cos(b.rotationY), lean: 0.006 };
  const wall = hexRgb("#f0dcb4");
  const tw = 3.4;
  const shaftH = 24;
  const cz = b.l / 2 - tw - 0.5; // sits on the street-side corner of the hall block, toward the door
  box(out.walls, f, [-tw, -0.4, cz - tw], [tw, shaftH, cz + tw], wall, 1 / 3);
  box(out.trim, f, [-tw - 0.3, shaftH - 0.4, cz - tw - 0.3], [tw + 0.3, shaftH + 0.5, cz + tw + 0.3], hexRgb("#f4ead6"), 1 / 3);
  // belfry: four dark arched openings
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const o = tw + 0.02;
    const w2 = 1.1;
    const P = (du: number, y: number): V3 => (nz !== 0 ? [du, y, cz + nz * o] : [nx * o, y, cz + du]);
    const a = P(-w2, shaftH - 4.4);
    const bq = P(w2, shaftH - 4.4);
    const c = P(w2, shaftH - 1.2);
    const d = P(-w2, shaftH - 1.2);
    if (nz > 0 || nx < 0) quad(out.glass, f, a, bq, c, d, [1, 1, 1], 1, 2);
    else quad(out.glass, f, bq, a, d, c, [1, 1, 1], 1, 2);
  }
  // glazed pyramid roof in bands: teal, magenta, gold, repeated; four slopes
  const bands = ["#2aa7b4", "#d63a8c", "#e8b43c", "#2aa7b4", "#d63a8c", "#e8b43c", "#2aa7b4"];
  const roofH = 11;
  const r0 = tw + 0.9;
  const ring = (t: number): number => r0 * (1 - t);
  const yAt = (t: number) => shaftH + 0.5 + roofH * t;
  bands.forEach((c, i) => {
    const t0 = i / bands.length;
    const t1 = (i + 1) / bands.length;
    const col = hexRgb(c);
    const R = (r: number, y: number, k: number): V3 => {
      const sx = [1, 1, -1, -1][k];
      const sz = [1, -1, -1, 1][k];
      return [sx * r, y, cz + sz * r];
    };
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      quad(out.roofs, f, R(ring(t0), yAt(t0), k2), R(ring(t0), yAt(t0), k), R(ring(t1), yAt(t1), k), R(ring(t1), yAt(t1), k2), col, 1 / 2);
    }
  });
  box(out.trim, f, [-0.12, yAt(1) - 0.2, cz - 0.12], [0.12, yAt(1) + 2.2, cz + 0.12], hexRgb("#e8b43c"), 1);
  // pennant flags on a pole
  quad(out.roofs, f, [0.12, yAt(1) + 2.0, cz], [2.1, yAt(1) + 1.6, cz], [2.1, yAt(1) + 1.0, cz], [0.12, yAt(1) + 1.0, cz], hexRgb("#d63a8c"), 1);
  quad(out.roofs, f, [2.1, yAt(1) + 1.6, cz], [0.12, yAt(1) + 2.0, cz], [0.12, yAt(1) + 1.0, cz], [2.1, yAt(1) + 1.0, cz], hexRgb("#d63a8c"), 1);
}
