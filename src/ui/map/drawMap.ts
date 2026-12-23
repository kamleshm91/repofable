import type { LayoutModel, RoadSegment } from "@/types";
import type { DoorPath } from "@/world/doorPaths";
import { greenHeartCanopy, greenRing } from "@/world/greenPlan";
import { POI_STYLE, type MapPoi, type PoiKind } from "@/world/mapPois";

/*
 * One renderer for the full town map and the minimap (D-101): a 2D canvas, drawn from the layout and the plans in `mapInfo`, never from
 * the 3D scene. A view is a centre, a scale in pixels per metre and a rotation (the minimap turns with the courier; the full map keeps north
 * up). Only what is in view is drawn, so a town of thousands of houses costs the few hundred on screen.
 */

type Point = { x: number; z: number };

export interface MapView {
  cx: number;
  cz: number;
  /** Pixels per metre. */
  s: number;
  /** Radians: the map is turned so that world heading `rot` points up. 0 is north (-z) up. */
  rot: number;
  w: number;
  h: number;
}

export function toScreen(v: MapView, x: number, z: number): [number, number] {
  const dx = (x - v.cx) * v.s;
  const dy = (z - v.cz) * v.s;
  const c = Math.cos(v.rot);
  const n = Math.sin(v.rot);
  return [v.w / 2 + dx * c - dy * n, v.h / 2 + dx * n + dy * c];
}

export function toWorld(v: MapView, px: number, py: number): [number, number] {
  const ax = px - v.w / 2;
  const ay = py - v.h / 2;
  const c = Math.cos(v.rot);
  const n = Math.sin(v.rot);
  return [v.cx + (ax * c + ay * n) / v.s, v.cz + (-ax * n + ay * c) / v.s];
}

/** The view zoomed by `factor` about the screen point (px, py), which stays over the same spot of the town. */
export function zoomAt(v: MapView, px: number, py: number, factor: number, min: number, max: number): MapView {
  const s = Math.max(min, Math.min(max, v.s * factor));
  const [wx, wz] = toWorld(v, px, py);
  const next = { ...v, s };
  const [qx, qz] = toWorld(next, px, py);
  return { ...next, cx: v.cx + (wx - qx), cz: v.cz + (wz - qz) };
}

/** The view moved by a screen drag of (dx, dy) pixels. */
export function panBy(v: MapView, dx: number, dy: number): MapView {
  const [ax, az] = toWorld(v, v.w / 2 - dx, v.h / 2 - dy);
  return { ...v, cx: ax, cz: az };
}

export interface TownMapData {
  layout: Pick<LayoutModel, "lots" | "districts" | "landmarks" | "bounds">;
  streets: readonly RoadSegment[];
  /** Bounding boxes of `streets`, for culling. */
  boxes: ReadonlyArray<[number, number, number, number]>;
  names: ReadonlyMap<string, string>;
  island: { width: number; depth: number; radius: number } | null;
  /** The square's paving: its kerb, as drawn (D-108), or a round square. */
  market: { x: number; z: number; r: number; outline?: ReadonlyArray<{ x: number; z: number }> } | null;
  /** The neighbourhood squares (D-111), drawn like the market square. */
  squares?: ReadonlyArray<{ x: number; z: number; r: number; outline?: ReadonlyArray<{ x: number; z: number }> }>;
  pois: readonly MapPoi[];
  /** The houses' garden walks (D-103), drawn once the map is close enough to tell them from the streets. */
  doorPaths?: readonly DoorPath[];
}

export function streetBoxes(streets: readonly RoadSegment[]): Array<[number, number, number, number]> {
  return streets.map((r) => {
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (const p of r.points) {
      x0 = Math.min(x0, p.x);
      z0 = Math.min(z0, p.z);
      x1 = Math.max(x1, p.x);
      z1 = Math.max(z1, p.z);
    }
    const h = r.width / 2;
    return [x0 - h, z0 - h, x1 + h, z1 + h];
  });
}

export const COLORS = {
  sea: "#7cc3e4",
  beach: "#efe2b4",
  land: "#bfe2a0",
  district: "rgba(255,255,255,0.16)",
  districtEdge: "rgba(60,96,44,0.28)",
  plaza: "#f3e3bf",
  plazaEdge: "#cfae74",
  roadCase: "#8d97a3",
  road: "#ffffff",
  ring: "#fff6d8",
  path: "#e9d9b0",
  walk: "#ece6da",
  walkEdge: "#a89c88",
  green: "#93cf6e",
  greenEdge: "#5f9e44",
  greenTree: "#4e8f3a",
  bridge: "#b98a5a",
  house: "#d9a77f",
  houseEdge: "#9c6a46",
  hall: "#e58c78",
  route: "#a855f7",
  routeCase: "#4c1d95",
  label: "#1f2a1c",
  halo: "rgba(255,255,255,0.92)",
};

/** World-space rectangle (x0, z0, x1, z1) the view can see, a little padded. */
function viewBox(v: MapView, pad = 20): [number, number, number, number] {
  const r = Math.hypot(v.w, v.h) / 2 / v.s + pad;
  return [v.cx - r, v.cz - r, v.cx + r, v.cz + r];
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, z: number, w: number, d: number, r: number) {
  const rr = Math.min(r, w / 2, d / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, z);
  ctx.arcTo(x + w, z, x + w, z + d, rr);
  ctx.arcTo(x + w, z + d, x, z + d, rr);
  ctx.arcTo(x, z + d, x, z, rr);
  ctx.arcTo(x, z, x + w, z, rr);
  ctx.closePath();
}

const linePath = (ctx: CanvasRenderingContext2D, pts: readonly Point[]) => {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z)));
};

/** Land, folders, the square, the streets and the houses, in world space under the view's transform. */
export function drawGround(ctx: CanvasRenderingContext2D, v: MapView, d: TownMapData, hallId?: string) {
  // The caller's transform maps CSS pixels to the canvas (device pixel ratio included): the sea fills the whole view under it, so
  // nothing from the last frame is left showing.
  ctx.fillStyle = COLORS.sea;
  ctx.fillRect(0, 0, v.w, v.h);
  ctx.save();
  ctx.translate(v.w / 2, v.h / 2);
  ctx.rotate(v.rot);
  ctx.scale(v.s, v.s);
  ctx.translate(-v.cx, -v.cz);
  const px = 1 / v.s;
  const [x0, z0, x1, z1] = viewBox(v);
  const { width, depth } = d.layout.bounds;
  const isl = d.island ?? { width: width + 40, depth: depth + 40, radius: 20 };
  ctx.fillStyle = COLORS.beach;
  roundRect(ctx, -isl.width / 2, -isl.depth / 2, isl.width, isl.depth, isl.radius);
  ctx.fill();
  const inset = 5;
  ctx.fillStyle = COLORS.land;
  roundRect(ctx, -isl.width / 2 + inset, -isl.depth / 2 + inset, isl.width - 2 * inset, isl.depth - 2 * inset, Math.max(0, isl.radius - inset));
  ctx.fill();

  // Top folders as soft blocks, so neighbourhoods read at a glance.
  ctx.lineWidth = px;
  for (const f of d.layout.districts) {
    if (f.level !== 1) continue;
    if (f.x + f.width / 2 < x0 || f.x - f.width / 2 > x1 || f.z + f.length / 2 < z0 || f.z - f.length / 2 > z1) continue;
    ctx.fillStyle = COLORS.district;
    ctx.strokeStyle = COLORS.districtEdge;
    ctx.fillRect(f.x - f.width / 2, f.z - f.length / 2, f.width, f.length);
    ctx.strokeRect(f.x - f.width / 2, f.z - f.length / 2, f.width, f.length);
  }

  // Greens (D-102): a lusher lawn with its ring of trees, so the parks read as parks.
  for (const g of d.layout.landmarks) {
    if (g.kind !== "green" || !g.width || !g.length) continue;
    if (g.x + g.width / 2 < x0 || g.x - g.width / 2 > x1 || g.z + g.length / 2 < z0 || g.z - g.length / 2 > z1) continue;
    ctx.fillStyle = COLORS.green;
    ctx.strokeStyle = COLORS.greenEdge;
    ctx.lineWidth = px;
    roundRect(ctx, g.x - g.width / 2, g.z - g.length / 2, g.width, g.length, Math.min(4, g.width / 6));
    ctx.fill();
    ctx.stroke();
    if (v.s > 0.9) {
      // The tree ring and the big tree in the middle, where the walk world plants them.
      ctx.fillStyle = COLORS.greenTree;
      for (const t of greenRing(g)) {
        ctx.beginPath();
        ctx.arc(t.x, t.z, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(g.x, g.z, greenHeartCanopy(g) / 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (const sq of [...(d.market ? [d.market] : []), ...(d.squares ?? [])]) {
    ctx.fillStyle = COLORS.plaza;
    ctx.strokeStyle = COLORS.plazaEdge;
    ctx.lineWidth = 1.5 * px;
    ctx.beginPath();
    const o = sq.outline;
    if (o && o.length > 2) {
      ctx.moveTo(o[0].x, o[0].z);
      for (let i = 1; i < o.length; i++) ctx.lineTo(o[i].x, o[i].z);
      ctx.closePath();
    } else ctx.arc(sq.x, sq.z, sq.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Garden walks under the streets, so each runs into its footpath; only close up, where a metre is over a pixel.
  if (d.doorPaths && v.s > 1.2) {
    for (const [color, extra] of [[COLORS.walkEdge, 0.5], [COLORS.walk, 0]] as const) {
      ctx.strokeStyle = color;
      ctx.lineCap = "butt";
      ctx.lineJoin = "miter";
      for (const w of d.doorPaths) {
        const a = w.points[0];
        if (a.x < x0 || a.x > x1 || a.z < z0 || a.z > z1) continue;
        ctx.lineWidth = w.width + extra;
        linePath(ctx, w.points);
        ctx.stroke();
      }
    }
  }

  // Streets: a grey casing under a white top, widest last so main roads sit over side streets at a junction.
  const visible = d.streets.map((r, i) => ({ r, b: d.boxes[i] })).filter(({ b }) => b[2] >= x0 && b[0] <= x1 && b[3] >= z0 && b[1] <= z1);
  visible.sort((a, b) => a.r.width - b.r.width);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const minW = 1.6 * px;
  for (const { r } of visible) {
    ctx.strokeStyle = r.kind === "bridge" ? COLORS.bridge : COLORS.roadCase;
    ctx.lineWidth = Math.max(minW, r.width) + 1.4 * px;
    linePath(ctx, r.points);
    ctx.stroke();
  }
  for (const { r } of visible) {
    ctx.strokeStyle = r.kind === "path" ? COLORS.path : r.kind === "bridge" ? COLORS.path : r.id.startsWith("ring") ? COLORS.ring : COLORS.road;
    ctx.lineWidth = Math.max(minW, r.width);
    linePath(ctx, r.points);
    ctx.stroke();
  }

  // Houses as their own footprints, turned as they stand.
  ctx.lineWidth = px;
  const edges = v.s > 1.5;
  for (const l of d.layout.lots) {
    if (l.x < x0 || l.x > x1 || l.z < z0 || l.z > z1) continue;
    ctx.save();
    ctx.translate(l.x, l.z);
    ctx.rotate(-l.rotationY);
    // A house stands a little inside its plot.
    const w = Math.max(l.width * 0.78, 1.2 * px);
    const h = Math.max(l.length * 0.78, 1.2 * px);
    ctx.fillStyle = l.fileId === hallId ? COLORS.hall : COLORS.house;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    if (edges) {
      ctx.strokeStyle = COLORS.houseEdge;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
    }
    ctx.restore();
  }
  ctx.restore();
}

/** The route as a game draws it: a thick bright line with a dark edge, from the courier to the marker. */
export function drawRoute(ctx: CanvasRenderingContext2D, v: MapView, pts: readonly Point[], width = 6, dashed = false) {
  if (pts.length < 2) return;
  const scr = pts.map((p) => toScreen(v, p.x, p.z));
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (dashed) ctx.setLineDash([width * 1.6, width * 1.2]);
  const path = () => {
    ctx.beginPath();
    scr.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  };
  ctx.strokeStyle = COLORS.routeCase;
  ctx.lineWidth = width + 3;
  path();
  ctx.stroke();
  ctx.strokeStyle = COLORS.route;
  ctx.lineWidth = width;
  path();
  ctx.stroke();
  ctx.restore();
}

/** A place's icon, centred on (x, y) in screen pixels. */
export function drawPoi(ctx: CanvasRenderingContext2D, x: number, y: number, kind: PoiKind, r: number, ring = false) {
  const st = POI_STYLE[kind];
  ctx.save();
  ctx.fillStyle = st.color;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(1.5, r * 0.22);
  ctx.beginPath();
  if (st.square) {
    const k = r * 0.9;
    ctx.roundRect(x - k, y - k, 2 * k, 2 * k, r * 0.3);
  } else ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (ring) {
    ctx.strokeStyle = COLORS.route;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, r + 4, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${Math.round(r * 1.15)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(st.glyph, x, y + r * 0.06);
  ctx.restore();
}

/** The courier: a white arrow with a dark edge pointing the way they face. `angle` is the screen angle (0 up, clockwise). */
export function drawPlayer(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#111827";
  ctx.lineWidth = Math.max(1.5, r * 0.2);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.75, r * 0.8);
  ctx.lineTo(0, r * 0.42);
  ctx.lineTo(-r * 0.75, r * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** The marker: a purple pin whose tip is at (x, y). */
export function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save();
  ctx.fillStyle = COLORS.route;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(1.5, r * 0.25);
  ctx.beginPath();
  ctx.arc(x, y - r * 1.7, r, Math.PI * 0.82, Math.PI * 2.18);
  ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(x, y - r * 1.7, r * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

type Rect = [number, number, number, number];
const overlaps = (a: Rect, list: readonly Rect[]) => list.some((b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]);

function haloText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  ctx.lineWidth = 3;
  ctx.strokeStyle = COLORS.halo;
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
}

/** Text labels that do not collide: folder names, street names, place names, and house names close up. Returns the icon hit areas. */
export function drawLabels(ctx: CanvasRenderingContext2D, v: MapView, d: TownMapData, opts: { kinds: ReadonlySet<PoiKind>; fileName: (id: string) => string; selected?: string | null; iconScale?: number }) {
  const taken: Rect[] = [];
  const shown: Array<{ poi: MapPoi; x: number; y: number; r: number }> = [];
  const on = (x: number, y: number, m = 0) => x >= -m && y >= -m && x <= v.w + m && y <= v.h + m;
  const k = opts.iconScale ?? 1;

  // Icons first: a game map never hides a place behind a label.
  const pois = d.pois.filter((p) => opts.kinds.has(p.kind) && v.s >= POI_STYLE[p.kind].zoom);
  const big = (p: MapPoi) => (POI_STYLE[p.kind].zoom === 0 ? 1 : 0);
  pois.sort((a, b) => big(b) - big(a));
  for (const p of pois) {
    const [x, y] = toScreen(v, p.x, p.z);
    if (!on(x, y, 12)) continue;
    const r = (big(p) ? 9 : 7) * k;
    const box: Rect = [x - r, y - r, x + r, y + r];
    if (!big(p) && overlaps(box, taken)) continue;
    taken.push(box);
    shown.push({ poi: p, x, y, r });
  }

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.label;
  ctx.lineJoin = "round";

  // Folder names: top folders from the start, deeper ones as their blocks grow large enough to hold them.
  const folders = d.layout.districts.filter((f) => f.level >= 1 && f.width * v.s > (f.level === 1 ? 70 : 120) && f.length * v.s > 40 && f.level <= (v.s > 2.5 ? 3 : v.s > 1.2 ? 2 : 1));
  folders.sort((a, b) => a.level - b.level || b.width * b.length - a.width * a.length);
  for (const f of folders) {
    const [x, y] = toScreen(v, f.x, f.z);
    if (!on(x, y)) continue;
    const size = f.level === 1 ? 13 : 11;
    ctx.font = `${f.level === 1 ? 800 : 700} ${size}px system-ui, sans-serif`;
    const text = f.level === 1 ? f.label.toUpperCase() : f.label;
    const w = Math.min(ctx.measureText(text).width, f.width * v.s - 8);
    const box: Rect = [x - w / 2 - 3, y - size / 2 - 2, x + w / 2 + 3, y + size / 2 + 2];
    if (overlaps(box, taken)) continue;
    taken.push(box);
    ctx.fillStyle = f.level === 1 ? "rgba(24,52,20,0.9)" : "rgba(40,64,36,0.8)";
    ctx.lineWidth = 3;
    ctx.strokeStyle = COLORS.halo;
    ctx.strokeText(text, x, y, w);
    ctx.fillText(text, x, y, w);
  }

  // Street names along the street, once streets are wide enough on screen to be read along.
  if (v.s >= 1.3) {
    ctx.font = "italic 600 10px system-ui, sans-serif";
    ctx.fillStyle = "#475569";
    const [x0, z0, x1, z1] = viewBox(v, 0);
    d.streets.forEach((r, i) => {
      const name = d.names.get(r.id);
      const b = d.boxes[i];
      if (!name || b[2] < x0 || b[0] > x1 || b[3] < z0 || b[1] > z1) return;
      // the longest straight stretch carries the name
      let best = -1;
      let len = 0;
      for (let j = 1; j < r.points.length; j++) {
        const l = Math.hypot(r.points[j].x - r.points[j - 1].x, r.points[j].z - r.points[j - 1].z);
        if (l > len) {
          len = l;
          best = j;
        }
      }
      const tw = ctx.measureText(name).width;
      if (best < 0 || len * v.s < tw + 24) return;
      const a = r.points[best - 1];
      const c = r.points[best];
      const [ax, ay] = toScreen(v, a.x, a.z);
      const [cx, cy] = toScreen(v, c.x, c.z);
      const mx = (ax + cx) / 2;
      const my = (ay + cy) / 2;
      if (!on(mx, my)) return;
      let ang = Math.atan2(cy - ay, cx - ax);
      if (ang > Math.PI / 2) ang -= Math.PI;
      if (ang < -Math.PI / 2) ang += Math.PI;
      const ex = Math.abs(Math.cos(ang)) * tw / 2 + 6;
      const ey = Math.abs(Math.sin(ang)) * tw / 2 + 6;
      const box: Rect = [mx - ex, my - ey, mx + ex, my + ey];
      if (overlaps(box, taken)) return;
      taken.push(box);
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(ang);
      haloText(ctx, name, 0, 0);
      ctx.restore();
    });
  }

  // Place names beside their icons, the big places always and the small ones when zoomed in.
  ctx.font = "700 11px system-ui, sans-serif";
  ctx.textAlign = "left";
  for (const s of shown) {
    const big = POI_STYLE[s.poi.kind].zoom === 0;
    if (!big && v.s < 2.2 && s.poi.id !== opts.selected) continue;
    const tw = ctx.measureText(s.poi.label).width;
    const x = s.x + s.r + 4;
    const box: Rect = [x - 2, s.y - 8, x + tw + 2, s.y + 8];
    if (overlaps(box, taken.filter((t) => t[0] !== s.x - s.r || t[1] !== s.y - s.r))) continue;
    taken.push(box);
    ctx.fillStyle = "#111827";
    haloText(ctx, s.poi.label, x, s.y);
  }

  // House names when a house is big enough on screen to be pointed at.
  if (v.s >= 4.5) {
    ctx.font = "600 10px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#3b2414";
    for (const l of d.layout.lots) {
      const [x, y] = toScreen(v, l.x, l.z);
      if (!on(x, y)) continue;
      const name = opts.fileName(l.fileId);
      const tw = Math.min(ctx.measureText(name).width, l.width * v.s * 1.1);
      const box: Rect = [x - tw / 2 - 2, y - 7, x + tw / 2 + 2, y + 7];
      if (overlaps(box, taken)) continue;
      taken.push(box);
      ctx.lineWidth = 3;
      ctx.strokeStyle = COLORS.halo;
      ctx.strokeText(name, x, y, tw);
      ctx.fillText(name, x, y, tw);
    }
  }
  ctx.restore();

  for (const s of shown) drawPoi(ctx, s.x, s.y, s.poi.kind, s.r, s.poi.id === opts.selected);
  return shown;
}

/** A scale bar for the view: a round number of metres about 90 pixels long. */
export function scaleBar(s: number): { metres: number; px: number } {
  const want = 90 / s;
  const steps = [1, 2, 5];
  let m = 1;
  for (let e = 0; e < 6; e++) for (const st of steps) if (st * 10 ** e <= want) m = st * 10 ** e;
  return { metres: m, px: m * s };
}
