import { corridor } from "./checks";
import { obbCorners, pointObbDistance, pointSegment, type Obb, type Pt } from "./geometry";
import type { AuditReport, AuditWorld } from "./types";

export const CHUNK = 32;

export interface Raster {
  width: number;
  height: number;
  rgba: Uint8Array;
}

type Color = [number, number, number, number?];

/** Top-down debug image: footprints, roads, nav graph and chunk bounds, each in its own color. */
export function renderDebug(world: AuditWorld, report: AuditReport, maxSide = 2400): Raster {
  const pad = 20;
  const { minX, minZ, maxX, maxZ } = world.bounds;
  const wm = maxX - minX + pad * 2;
  const hm = maxZ - minZ + pad * 2;
  const px = Math.min(world.garden ? 6 : 2, maxSide / Math.max(wm, hm)); // pixels per meter
  const width = Math.ceil(wm * px);
  const height = Math.ceil(hm * px);
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) rgba.set([58, 92, 52, 255], i * 4);
  const toPx = (p: Pt) => ({ x: (p.x - minX + pad) * px, y: (p.z - minZ + pad) * px });
  const toWorld = (ix: number, iy: number): Pt => ({ x: ix / px + minX - pad, z: iy / px + minZ - pad });
  const put = (ix: number, iy: number, c: Color) => {
    if (ix < 0 || iy < 0 || ix >= width || iy >= height) return;
    const o = (iy * width + ix) * 4;
    const a = (c[3] ?? 255) / 255;
    for (let k = 0; k < 3; k++) rgba[o + k] = Math.round(rgba[o + k] * (1 - a) + (c[k] as number) * a);
  };
  const disc = (p: Pt, r: number, c: Color) => {
    const q = toPx(p);
    const rr = Math.max(1.5, r * px);
    for (let y = Math.floor(q.y - rr); y <= q.y + rr; y++) for (let x = Math.floor(q.x - rr); x <= q.x + rr; x++) if (Math.hypot(x - q.x, y - q.y) <= rr) put(x, y, c);
  };
  const line = (a: Pt, b: Pt, c: Color) => {
    const p = toPx(a);
    const q = toPx(b);
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y)));
    for (let i = 0; i <= n; i++) put(Math.round(p.x + ((q.x - p.x) * i) / n), Math.round(p.y + ((q.y - p.y) * i) / n), c);
  };
  const band = (a: Pt, b: Pt, hw: number, c: Color) => {
    const pa = toPx(a);
    const pb = toPx(b);
    const m = hw * px + 1;
    for (let y = Math.floor(Math.min(pa.y, pb.y) - m); y <= Math.max(pa.y, pb.y) + m; y++) {
      for (let x = Math.floor(Math.min(pa.x, pb.x) - m); x <= Math.max(pa.x, pb.x) + m; x++) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        if (pointSegment(toWorld(x, y), a, b).dist <= hw) put(x, y, c);
      }
    }
  };

  // chunk bounds (faint), water, roads, buildings, props, lamps, nav, violations: drawn bottom to top
  const x0 = Math.ceil((minX - pad) / CHUNK) * CHUNK;
  const z0 = Math.ceil((minZ - pad) / CHUNK) * CHUNK;
  for (let x = x0; x <= maxX + pad; x += CHUNK) line({ x, z: minZ - pad }, { x, z: maxZ + pad }, [255, 255, 255, 40]);
  for (let z = z0; z <= maxZ + pad; z += CHUNK) line({ x: minX - pad, z }, { x: maxX + pad, z }, [255, 255, 255, 40]);
  for (const w of world.water) for (let i = 1; i < w.center.length; i++) band(w.center[i - 1], w.center[i], w.halfWidth, [60, 120, 200]);
  for (const r of world.roads) {
    const col: Color = r.kind === "bridge" || r.kind === "ford" ? [150, 110, 70] : r.kind === "path" ? [190, 170, 130] : [120, 120, 125];
    for (let i = 1; i < r.points.length; i++) {
      if (r.sidewalk > 0) band(r.points[i - 1], r.points[i], corridor(r), [165, 165, 170]);
      band(r.points[i - 1], r.points[i], r.width / 2, col);
    }
  }
  for (const b of world.buildings) {
    const c = obbCorners(b);
    const xs = c.map((p) => toPx(p).x);
    const ys = c.map((p) => toPx(p).y);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
      for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) if (pointObbDistance(b, toWorld(x + 0.5, y + 0.5)) === 0) put(x, y, [220, 130, 50]);
    }
    const s = Math.sin(b.rotationY);
    const co = Math.cos(b.rotationY);
    line({ x: b.x, z: b.z }, { x: b.x + s * (b.l / 2 + 1), z: b.z + co * (b.l / 2 + 1) }, [255, 255, 255]); // door direction
  }
  const fill = (o: Obb, c: Color) => {
    const cs = obbCorners(o);
    const xs = cs.map((p) => toPx(p).x);
    const ys = cs.map((p) => toPx(p).y);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) if (pointObbDistance(o, toWorld(x + 0.5, y + 0.5)) === 0) put(x, y, c);
  };
  const outline = (o: Obb, c: Color) => {
    const cs = obbCorners(o);
    for (let i = 0; i < 4; i++) line(cs[i], cs[(i + 1) % 4], c);
  };
  for (const p of world.plots ?? []) outline(p, [255, 255, 255, 70]);
  const GARDEN_COLOR: Record<string, Color> = { flowerbed: [235, 90, 160], pot: [235, 90, 160], bush: [20, 110, 40], tree: [10, 80, 30, 200], "veg-patch": [140, 100, 50], woodpile: [110, 70, 30], "laundry-line": [240, 240, 240], doormat: [90, 60, 30] };
  for (const g of world.garden ?? []) fill(g, GARDEN_COLOR[g.kind] ?? [200, 200, 0]);
  for (const f of world.fences ?? []) for (let i = 1; i < f.pts.length; i++) line(f.pts[i - 1], f.pts[i], [250, 235, 190]);
  for (const f of world.fences ?? []) disc({ x: f.gate.x, z: f.gate.z }, 0.5, [255, 140, 0]);
  for (const p of world.props) disc(p, p.r, [30, 160, 60]);
  for (const l of world.lamps) disc(l, 0.4, [255, 230, 60]);
  for (const path of world.nav ?? world.roads.map((r) => r.points)) for (let i = 1; i < path.length; i++) line(path[i - 1], path[i], [60, 230, 230]);
  for (const v of report.violations) {
    disc({ x: v.x, z: v.z }, 3, [255, 0, 0]);
  }
  return { width, height, rgba };
}
