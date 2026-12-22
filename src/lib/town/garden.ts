import { hash32, mulberry32, round3 } from "../layout/random";
import type { Pt } from "../audit/geometry";
import { APRON, BACK, SETBACK } from "./fill";
import type { Fence, FenceStyle, GardenItem, GardenKind, GardenZone, TownBuilding, TownPlot } from "./types";

/*
 * Garden grammar (D-056). One plot = one house plus four zones, all worked out in the house's own frame:
 *   u runs along the frontage (left to right as seen from the street side), v runs from the house toward the street (+v is the door side).
 *   boundary  a single closed chain of fence, hedge or wall, inset from the plot edge, open only at the gate on the door path
 *   front     door mat inside the apron, pots 0.8 m beside it, flowerbeds along the front wall, never in front of the door
 *   side      bushes in the 2 m side yards
 *   back      trees in the back corners, vegetable patch, woodpile, laundry line
 * Pieces are scattered with Poisson-disk samples and accepted only when they clear every exclusion mask: house footprint, door apron
 * plus 0.8 m, the door path, the boundary line plus 0.6 m, and the pieces already placed.
 */

export const ROOF_OVERHANG = 0.5;
export const FENCE_CLEAR = 0.6; // pieces stay this far from the boundary line (edge to line)
export const APRON_CLEAR = 0.8; // nothing but a mat, and pots this far to the side
export const GATE_WIDTH = 2;
const GAP = 0.12; // between two pieces

export const GARDEN_SIZE: Record<GardenKind, { w: number; l: number }> = {
  flowerbed: { w: 1.4, l: 0.5 },
  pot: { w: 0.4, l: 0.4 },
  bush: { w: 0.9, l: 0.9 },
  tree: { w: 2, l: 2 },
  "veg-patch": { w: 2, l: 1 },
  woodpile: { w: 1.2, l: 0.6 },
  "laundry-line": { w: 2.4, l: 0.4 },
  doormat: { w: 0.9, l: 0.5 },
};

const STYLE_THICKNESS: Record<FenceStyle, number> = { picket: 0.1, hedge: 0.7, "stone-wall": 0.4 };

interface Rect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}
const rectsOverlap = (a: Rect, b: Rect, gap = 0): boolean => a.u0 < b.u1 + gap && a.u1 > b.u0 - gap && a.v0 < b.v1 + gap && a.v1 > b.v0 - gap;
const around = (u: number, v: number, w: number, l: number): Rect => ({ u0: u - w / 2, u1: u + w / 2, v0: v - l / 2, v1: v + l / 2 });
const inside = (r: Rect, outer: Rect): boolean => r.u0 >= outer.u0 - 1e-9 && r.u1 <= outer.u1 + 1e-9 && r.v0 >= outer.v0 - 1e-9 && r.v1 <= outer.v1 + 1e-9;

/** Bridson's Poisson-disk sampling in a rectangle; deterministic through `rng`. Returns points at least `r` apart. */
export function poissonDisk(rng: () => number, rect: Rect, r: number, tries = 24): Array<{ u: number; v: number }> {
  const w = rect.u1 - rect.u0;
  const h = rect.v1 - rect.v0;
  if (w <= 0 || h <= 0) return [];
  const cell = r / Math.SQRT2;
  const gw = Math.max(1, Math.ceil(w / cell));
  const gh = Math.max(1, Math.ceil(h / cell));
  const grid = new Int32Array(gw * gh).fill(-1);
  const pts: Array<{ u: number; v: number }> = [];
  const active: number[] = [];
  const cellOf = (p: { u: number; v: number }) => ({ i: Math.min(gw - 1, Math.floor((p.u - rect.u0) / cell)), j: Math.min(gh - 1, Math.floor((p.v - rect.v0) / cell)) });
  const ok = (p: { u: number; v: number }): boolean => {
    if (p.u < rect.u0 || p.u > rect.u1 || p.v < rect.v0 || p.v > rect.v1) return false;
    const c = cellOf(p);
    for (let j = Math.max(0, c.j - 2); j <= Math.min(gh - 1, c.j + 2); j++)
      for (let i = Math.max(0, c.i - 2); i <= Math.min(gw - 1, c.i + 2); i++) {
        const k = grid[j * gw + i];
        if (k >= 0 && Math.hypot(pts[k].u - p.u, pts[k].v - p.v) < r) return false;
      }
    return true;
  };
  const add = (p: { u: number; v: number }) => {
    const c = cellOf(p);
    grid[c.j * gw + c.i] = pts.length;
    active.push(pts.length);
    pts.push(p);
  };
  add({ u: rect.u0 + rng() * w, v: rect.v0 + rng() * h });
  while (active.length) {
    const ai = Math.floor(rng() * active.length);
    const base = pts[active[ai]];
    let found = false;
    for (let t = 0; t < tries; t++) {
      const a = rng() * Math.PI * 2;
      const d = r * (1 + rng());
      const p = { u: base.u + Math.cos(a) * d, v: base.v + Math.sin(a) * d };
      if (ok(p)) {
        add(p);
        found = true;
        break;
      }
    }
    if (!found) active.splice(ai, 1);
  }
  return pts;
}

export interface GardenResult {
  items: GardenItem[];
  fence: Fence;
}

/** The garden of one plot. Pure: the same building always gets the same garden. */
export function makeGarden(b: TownBuilding, plot: TownPlot): GardenResult {
  const rng = mulberry32(hash32(`garden:${b.id}`));
  const F = plot.w;
  const hl = b.l / 2;
  const hw = b.w / 2;
  const sin = Math.sin(b.rotationY);
  const cos = Math.cos(b.rotationY);
  const world = (u: number, v: number): Pt => ({ x: round3(b.x + u * cos + v * sin), z: round3(b.z - u * sin + v * cos) });

  // ---- boundary: style from the seed, line inset so that its full thickness stays inside the plot
  const styles: FenceStyle[] = ["picket", "picket", "hedge", "stone-wall"];
  const style = styles[Math.floor(rng() * styles.length)];
  const thick = STYLE_THICKNESS[style];
  const inset = thick / 2 + 0.05;
  const lu0 = -F / 2 + inset;
  const lu1 = F / 2 - inset;
  const lvF = hl + SETBACK - inset;
  const lvB = -(hl + BACK) + inset;
  const gu = GATE_WIDTH / 2;
  const chain: Pt[] = [world(gu, lvF), world(lu1, lvF), world(lu1, lvB), world(lu0, lvB), world(lu0, lvF), world(-gu, lvF)];
  // a long picket side gets a corner-less midpoint so each section stays short enough to model as repeated panels
  const fence: Fence = { id: `fence:${b.id}`, plotId: plot.id, style, thickness: thick, pts: chain, gate: { ...world(0, lvF), width: GATE_WIDTH, rotationY: b.rotationY } };

  // ---- exclusion masks (local rectangles)
  const m = FENCE_CLEAR + thick / 2; // from the boundary line to a piece's edge
  const inner: Rect = { u0: lu0 + m, u1: lu1 - m, v0: lvB + m, v1: lvF - m };
  const footprint = (extra: number): Rect => ({ u0: -hw - extra, u1: hw + extra, v0: -hl - extra, v1: hl + extra });
  const apron: Rect = { u0: -APRON.w / 2 - APRON_CLEAR, u1: APRON.w / 2 + APRON_CLEAR, v0: hl - APRON_CLEAR, v1: hl + APRON.d + APRON_CLEAR };
  const pathStrip: Rect = { u0: -1.3, u1: 1.3, v0: hl, v1: lvF + 1 };
  const placed: Rect[] = [];
  const items: GardenItem[] = [];
  const counts = new Map<GardenKind, number>();

  const tryPlace = (kind: GardenKind, zone: GardenZone, u: number, v: number, turned: boolean, opts: { ignoreApron?: boolean; ignorePath?: boolean; area?: Rect } = {}): boolean => {
    const sz = GARDEN_SIZE[kind];
    const w = turned ? sz.l : sz.w;
    const l = turned ? sz.w : sz.l;
    const r = around(u, v, w, l);
    if (!inside(r, opts.area ?? inner)) return false;
    // trees and laundry stand clear of the roof overhang; everything else only of the walls
    if (rectsOverlap(r, footprint(kind === "tree" ? ROOF_OVERHANG + 0.15 : 0.15))) return false;
    if (!opts.ignoreApron && rectsOverlap(r, apron)) return false;
    if (!opts.ignorePath && rectsOverlap(r, pathStrip)) return false;
    for (const q of placed) if (rectsOverlap(r, q, GAP)) return false;
    placed.push(r);
    const p = world(u, v);
    const n = (counts.get(kind) ?? 0) + 1;
    counts.set(kind, n);
    items.push({ id: `garden:${b.id}:${kind}:${n}`, kind, zone, buildingId: b.id, plotId: plot.id, x: p.x, z: p.z, w: round3(w), l: round3(l), rotationY: b.rotationY });
    return true;
  };

  // ---- door: a mat inside the apron, two pots 0.8 m to the side of it
  tryPlace("doormat", "door", 0, hl + 0.4, false, { ignoreApron: true, ignorePath: true, area: { u0: -2, u1: 2, v0: hl, v1: hl + 1.5 } });
  if (hw >= 2.6) {
    // a pot's edge must stay 0.8 m from the apron: center at apron half width + 0.8 + half pot
    const pu = APRON.w / 2 + APRON_CLEAR + 0.25;
    for (const s of [-1, 1]) tryPlace("pot", "door", s * pu, hl + 0.4, false, { ignoreApron: true });
  }

  // ---- front yard: flowerbeds along the front wall (the walls start beside the pots), then Poisson bushes
  const bedV = hl + 0.2 + GARDEN_SIZE.flowerbed.l / 2;
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const u = s * (APRON.w / 2 + APRON_CLEAR + 0.9 + k * (GARDEN_SIZE.flowerbed.w + 0.2));
      if (rng() < 0.8) tryPlace("flowerbed", "front", u, bedV, false);
    }
  }
  const scatter = (zone: GardenZone, area: Rect, kind: GardenKind, minDist: number, max: number, turned = false) => {
    let n = 0;
    for (const p of poissonDisk(rng, area, minDist)) {
      if (n >= max) break;
      if (tryPlace(kind, zone, p.u, p.v, turned, { area })) n++;
    }
  };
  scatter("front", { ...inner, v0: hl + 0.6 }, "bush", 2.6, 3);

  // ---- side yards: bushes between the house and the boundary
  scatter("side", { u0: inner.u0, u1: -hw - 0.15, v0: -hl, v1: hl }, "bush", 2.2, 2);
  scatter("side", { u0: hw + 0.15, u1: inner.u1, v0: -hl, v1: hl }, "bush", 2.2, 2);

  // ---- back yard: trees at the back corners first, then what is left
  const back: Rect = { u0: inner.u0, u1: inner.u1, v0: inner.v0, v1: -hl - 0.15 };
  const t = GARDEN_SIZE.tree.w / 2;
  if (rng() < 0.85) tryPlace("tree", "back", back.u0 + t, back.v0 + t, false);
  if (rng() < 0.85) tryPlace("tree", "back", back.u1 - t, back.v0 + t, false);
  scatter("back", back, "veg-patch", 3, 1);
  scatter("back", back, "woodpile", 2, 1);
  scatter("back", back, "laundry-line", 2.6, 1);
  return { items, fence };
}
