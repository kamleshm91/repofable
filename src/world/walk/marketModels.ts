import { type BufferGeometry } from "three";
import { hash32 } from "@/lib/layout/random";
import { STALL, type MarketStall, type Trade } from "../marketPlan";
import { PLAYER_SCALE } from "./state";
import { Mesher } from "./vehicles/builder";

/*
 * Market stalls in the town's chunky, rounded, hand-painted style, built from primitives in world units. A stall's front (the counter)
 * is local +z; the back is -z. Every stall is a sturdy frame with a sloped striped awning and a scalloped valance, a painted counter, a
 * back shelf, the goods of its trade on both, a sign board under the awning (the folder name is drawn on it by the layer), and a seller
 * standing behind the counter. A shopper may wait in front of it.
 */

const WOOD = "#B9824F";
const WOOD_DARK = "#7A4E2D";
const WOOD_LIGHT = "#D8A86E";
const CREAM = "#FFF3D6";
const SKIN = "#F0C9A0";
const EYE = "#2B2018";
const TROUSERS = "#3a4a7a";
const SHOE = "#4A3322";

type Look = { shirt: string; hat: string; hair: string };
type V3 = [number, number, number];

/** The sign's text area in stall-local coordinates (the layer lays the name texture here): a board standing on the awning's front edge, so it never hides the seller. */
export const SIGN = { w: 3.4, h: 0.7, y: STALL.h - 0.75 + 0.66, z: STALL.d / 2 + 0.28 } as const;

/** Lighter / darker shade of a hex colour (k > 0 lighter). */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k));
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/**
 * A chibi townsperson (same proportions as the vehicles' riders and the courier), standing at (x, z) and facing +z (`face` 1) or -z (-1).
 * `apron` adds a market apron; `lean` reaches the arms forward onto a counter.
 */
export function addPerson(m: Mesher, x: number, z: number, face: 1 | -1, look: Look, opts: { apron?: boolean; lean?: boolean; y?: number } = {}): void {
  const S = PLAYER_SCALE;
  const y0 = opts.y ?? 0;
  const P = (px: number, py: number, pz: number): V3 => [x + px * S * face, y0 + py * S, z + pz * S * face];
  const hipY = 0.44;
  const ty = hipY + 0.2;
  for (const s of [-1, 1]) {
    m.box(0.12 * S, 0.4 * S, 0.14 * S, TROUSERS, P(s * 0.09, hipY - 0.2, 0), [0, 0, 0], 0.05 * S);
    m.box(0.13 * S, 0.08 * S, 0.2 * S, SHOE, P(s * 0.09, hipY - 0.42, 0.04), [0, 0, 0], 0.03 * S);
  }
  m.box(0.34 * S, 0.36 * S, 0.26 * S, look.shirt, P(0, ty, 0), [0, 0, 0], 0.1 * S);
  if (opts.apron) m.block(0.3 * S, 0.34 * S, 0.02 * S, CREAM, P(0, ty - 0.06, 0.135));
  m.ball(0.27 * S, SKIN, P(0, ty + 0.5, 0.02), [1, 0.95, 0.95]);
  m.ball(0.285 * S, look.hair, P(0, ty + 0.55, -0.04), [1, 0.8, 0.95]);
  m.ball(0.29 * S, look.hat, P(0, ty + 0.66, 0), [1, 0.62, 1]);
  m.bead(0.055 * S, shade(look.hat, -0.3), P(0, ty + 0.84, 0));
  m.bead(0.032 * S, EYE, P(-0.095, ty + 0.5, 0.25));
  m.bead(0.032 * S, EYE, P(0.095, ty + 0.5, 0.25));
  const reach = opts.lean ? 0.36 : 0.14;
  for (const s of [-1, 1]) {
    m.box(0.1 * S, 0.1 * S, reach * S, look.shirt, P(s * 0.23, ty + 0.03, 0.06 + reach / 2), [opts.lean ? 0.25 * face : 0, 0, 0], 0.04 * S);
    m.bead(0.05 * S, SKIN, P(s * 0.23, ty - 0.02, 0.08 + reach));
  }
}

/** Goods of a trade in a row along x, standing on a surface at height y, centred at depth z, filling width w. */
export function goodsRow(m: Mesher, trade: Trade, y: number, z: number, w: number, seed: number, n = 5): void {
  const step = w / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + step * (i + 0.5);
    const h = hash32(`${seed}:${i}`);
    switch (trade) {
      case "fruit": {
        // A low crate heaped with one kind of fruit.
        const fruit = ["#E0402C", "#FF9A1F", "#8BD14A", "#FFD23A", "#9A4FBF"][h % 5];
        m.block(step * 0.86, 0.32, 0.72, WOOD, [x, y + 0.16, z]);
        m.block(step * 0.78, 0.04, 0.64, WOOD_DARK, [x, y + 0.3, z]);
        for (let k = 0; k < 6; k++) m.bead(0.17, fruit, [x + ((k % 3) - 1) * step * 0.24, y + 0.42 + (k >= 3 ? 0.1 : 0), z + (k >= 3 ? 0.06 : -0.12) + ((k % 2) - 0.5) * 0.08]);
        break;
      }
      case "bakery": {
        // Loaves on a board, a round cob, and a pie in turn.
        m.block(step * 0.84, 0.06, 0.66, WOOD_LIGHT, [x, y + 0.03, z]);
        if (i % 3 === 0) for (const dz of [-0.16, 0.16]) m.bead(0.16, "#C98A3A", [x, y + 0.2, z + dz], [2.2, 1, 1]);
        else if (i % 3 === 1) {
          m.bead(0.28, "#B8743A", [x, y + 0.24, z], [1, 0.75, 1]);
          m.block(0.3, 0.03, 0.04, "#E8C48A", [x, y + 0.44, z + 0.12]);
        } else {
          m.cyl(0.3, 0.27, 0.16, "#D9A65A", [x, y + 0.14, z], [0, 0, 0], 12);
          m.cyl(0.24, 0.24, 0.04, "#A8322C", [x, y + 0.23, z], [0, 0, 0], 12);
        }
        break;
      }
      case "books": {
        // Stacks of bound books in mixed colours, one open on a stand.
        const covers = ["#2F78E0", "#E0402C", "#3FAE4A", "#9A4FBF", "#FF9A1F", "#1FB5A8"];
        if (i === 2) {
          m.block(0.5, 0.05, 0.36, CREAM, [x - 0.24, y + 0.12, z], [0, 0, 0.18]);
          m.block(0.5, 0.05, 0.36, CREAM, [x + 0.24, y + 0.12, z], [0, 0, -0.18]);
        } else {
          const tall = 2 + (h % 3);
          for (let k = 0; k < tall; k++) m.block(step * 0.66, 0.13, 0.5, covers[(h + k) % covers.length], [x + ((k % 2) - 0.5) * 0.06, y + 0.07 + k * 0.14, z], [0, ((h >> k) % 5) * 0.06 - 0.12, 0]);
        }
        break;
      }
      case "remedies": {
        // Coloured glass bottles and stoppered jars.
        const glass = ["#6AD07A", "#8FD3FF", "#E85A9B", "#FFD36B", "#B48CF0"];
        for (let k = 0; k < 3; k++) {
          const c = glass[(h + k) % glass.length];
          const bx = x + (k - 1) * step * 0.28;
          const tall = 0.34 + ((h >> (k * 2)) % 3) * 0.08;
          m.cyl(0.11, 0.12, tall, c, [bx, y + tall / 2, z + ((k % 2) - 0.5) * 0.2], [0, 0, 0], 8);
          m.cyl(0.04, 0.05, 0.12, c, [bx, y + tall + 0.06, z + ((k % 2) - 0.5) * 0.2], [0, 0, 0], 6);
          m.bead(0.05, WOOD_DARK, [bx, y + tall + 0.14, z + ((k % 2) - 0.5) * 0.2]);
        }
        break;
      }
      case "flowers": {
        // Terracotta pots with a bunch of blooms each.
        const bloom = ["#FF8FB5", "#FFD23A", "#B48CF0", "#FF6B5A", "#FFFFFF"][h % 5];
        m.cyl(0.2, 0.15, 0.34, "#C8643A", [x, y + 0.17, z], [0, 0, 0], 10);
        m.bead(0.2, "#3FAE4A", [x, y + 0.42, z], [1.2, 0.7, 1.2]);
        m.flower(0.1, bloom, [x, y + 0.6, z], 0.12);
        for (let k = 0; k < 4; k++) m.flower(0.08, bloom, [x + Math.cos(k * 1.57 + 0.4) * 0.13, y + 0.52, z + Math.sin(k * 1.57 + 0.4) * 0.13], 0.06, k);
        break;
      }
      case "pottery": {
        // Jugs, vases and a stack of plates.
        const glaze = ["#2F78E0", "#E8E0C8", "#C8643A", "#1FB5A8"][h % 4];
        if (i % 2 === 0) {
          m.bead(0.24, glaze, [x, y + 0.24, z], [1, 1.1, 1]);
          m.cyl(0.09, 0.13, 0.2, glaze, [x, y + 0.52, z], [0, 0, 0], 10);
        } else for (let k = 0; k < 4; k++) m.cyl(0.26, 0.22, 0.05, k % 2 ? glaze : CREAM, [x, y + 0.03 + k * 0.06, z], [0, 0, 0], 12);
        break;
      }
      case "cloth": {
        // Rolled bolts of fabric lying across the counter, and folded stacks.
        const cloth = ["#E85A9B", "#2F78E0", "#FFD23A", "#3FAE4A", "#9A4FBF", "#FF6B5A"];
        if (i % 2 === 0) for (let k = 0; k < 2; k++) m.cyl(0.13, 0.13, 0.66, cloth[(h + k) % cloth.length], [x, y + 0.14 + k * 0.24, z + (k ? 0.02 : -0.06)], [Math.PI / 2, 0, 0], 10);
        else for (let k = 0; k < 3; k++) m.block(step * 0.7, 0.1, 0.48, cloth[(h + k * 2) % cloth.length], [x, y + 0.05 + k * 0.11, z]);
        break;
      }
    }
  }
}

/** One stall's geometry in its local frame, seller included (and the waiting shopper, in front of the counter). */
export function stallGeometry(s: MarketStall): BufferGeometry {
  const m = new Mesher();
  const { w, d, h } = STALL;
  const seed = hash32(s.folderId);
  const front = d / 2;
  const back = -d / 2;
  const frontTop = h - 0.75;

  // Frame: four posts, the back ones taller so the awning slopes towards the shoppers.
  for (const x of [-w / 2 + 0.15, w / 2 - 0.15]) {
    m.box(0.22, frontTop, 0.22, WOOD_DARK, [x, frontTop / 2, front - 0.15], [0, 0, 0], 0.05);
    m.box(0.22, h, 0.22, WOOD_DARK, [x, h / 2, back + 0.15], [0, 0, 0], 0.05);
  }
  // Counter: a painted front panel with planks, a wooden top that overhangs a little.
  const panel = shade(s.awning, 0.35);
  m.box(w - 0.4, 1.4, 0.16, panel, [0, 0.72, front - 0.2], [0, 0, 0], 0.05);
  for (let k = 0; k < 4; k++) m.block(w - 0.5, 0.04, 0.02, shade(panel, -0.15), [0, 0.32 + k * 0.3, front - 0.11]);
  m.box(w - 0.3, 0.12, 1.0, WOOD, [0, 1.48, front - 0.55], [0, 0, 0], 0.04);
  // Back shelf: two boards on a frame.
  m.box(w - 0.4, 2.6, 0.12, WOOD, [0, 1.3, back + 0.2], [0, 0, 0], 0.04);
  for (const y of [1.25, 2.2]) m.box(w - 0.5, 0.08, 0.5, WOOD_LIGHT, [0, y, back + 0.5], [0, 0, 0], 0.03);
  // Awning: alternating stripes on a slope from the back top to the front, and a scalloped valance along its front edge.
  const slope = Math.atan2(h - frontTop, d);
  const run = Math.hypot(d + 0.5, h - frontTop);
  const stripes = 7;
  for (let k = 0; k < stripes; k++) {
    const x = -w / 2 - 0.1 + ((w + 0.2) / stripes) * (k + 0.5);
    m.block((w + 0.2) / stripes + 0.005, 0.08, run, k % 2 === 0 ? s.awning : CREAM, [x, (h + frontTop) / 2 + 0.06, 0.25], [slope, 0, 0]);
  }
  for (let k = 0; k < stripes * 2; k++) {
    const x = -w / 2 - 0.1 + ((w + 0.2) / (stripes * 2)) * (k + 0.5);
    m.bead(0.2, Math.floor(k / 2) % 2 === 0 ? s.awning : CREAM, [x, frontTop - 0.08, front + 0.45], [1, 0.75, 0.35]);
  }
  // Sign board standing on the awning's front edge on two short posts; the name is drawn on it by the layer.
  for (const x of [-SIGN.w / 2 + 0.3, SIGN.w / 2 - 0.3]) m.block(0.08, 0.5, 0.08, WOOD_DARK, [x, SIGN.y - SIGN.h / 2 - 0.1, SIGN.z - 0.12]);
  m.box(SIGN.w + 0.24, SIGN.h + 0.2, 0.1, WOOD_DARK, [0, SIGN.y, SIGN.z - 0.08], [0, 0, 0], 0.04);
  m.block(SIGN.w + 0.04, SIGN.h + 0.02, 0.04, CREAM, [0, SIGN.y, SIGN.z - 0.02]);

  // Goods: on the counter, then the lower and upper shelf as the folder grows.
  goodsRow(m, s.trade, 1.54, front - 0.55, w - 0.7, seed);
  if (s.fill >= 2) goodsRow(m, s.trade, 1.29, back + 0.5, w - 0.8, seed + 1);
  if (s.fill >= 3) goodsRow(m, s.trade, 2.24, back + 0.5, w - 0.8, seed + 2);
  // A sack and a basket on the ground at the back corners.
  m.bead(0.42, "#D9C08A", [-w / 2 + 0.6, 0.38, back + 0.55], [1, 0.95, 1]);
  m.cyl(0.36, 0.3, 0.5, WOOD_LIGHT, [w / 2 - 0.6, 0.25, back + 0.55], [0, 0, 0], 10);

  // The seller behind the counter, leaning on it, facing the aisle.
  addPerson(m, ((seed % 5) - 2) * 0.25, front - 1.6, 1, s.seller, { apron: true, lean: true });
  if (s.shopper) addPerson(m, (((seed >>> 3) % 5) - 2) * 0.35, front + 1.25, -1, s.shopper, { lean: true });
  return m.build();
}

/** Stacked crates and a barrel, for an empty slot on the rim (local frame, front +z). */
export function cratesGeometry(): BufferGeometry {
  const m = new Mesher();
  m.box(1.2, 1.0, 1.0, WOOD, [-0.55, 0.5, 0], [0, 0.1, 0], 0.06);
  m.box(1.0, 0.85, 0.9, WOOD_LIGHT, [-0.45, 1.43, 0.05], [0, -0.15, 0], 0.06);
  m.cyl(0.5, 0.5, 1.2, WOOD_DARK, [0.8, 0.6, 0.1], [0, 0, 0], 12);
  for (const y of [0.25, 0.95]) m.cyl(0.52, 0.52, 0.08, "#5A5048", [0.8, y, 0.1], [0, 0, 0], 12);
  return m.build();
}

/** A round stone planter heaped with flowers. */
export function planterGeometry(): BufferGeometry {
  const m = new Mesher();
  m.cyl(0.78, 0.72, 0.6, "#CFC4B4", [0, 0.3, 0], [0, 0, 0], 14);
  m.cyl(0.66, 0.66, 0.06, "#6B4A2E", [0, 0.6, 0], [0, 0, 0], 14);
  m.bead(0.6, "#3FAE4A", [0, 0.78, 0], [1, 0.55, 1]);
  // Flowers standing out of the leaves (D-116): one in the middle, a ring of six round it, a pair of colours.
  const blooms = ["#FF8FB5", "#FFD23A", "#FFFFFF", "#B48CF0", "#FF6B5A"];
  m.flower(0.16, blooms[0], [0, 1.1, 0], 0.2);
  for (let k = 0; k < 6; k++) m.flower(0.13, blooms[k % 2 ? 2 : 4], [Math.cos(k * 1.047) * 0.36, 0.98, Math.sin(k * 1.047) * 0.36], 0.14, k);
  return m.build();
}

/** Where each street vendor's name board sits, in its local frame. */
export const VENDOR_SIGN: Record<VendorKindName, { w: number; h: number; y: number; z: number }> = {
  kiosk: { w: 2.5, h: 0.56, y: 3.3 + 0.58, z: 1.0 + 0.2 },
  icecream: { w: 1.7, h: 0.42, y: 0.98, z: 0.15 + 0.58 },
  flowercart: { w: 1.6, h: 0.42, y: 2.15, z: 1.0 + 0.02 },
  // Shows: the puppet booth's pediment, and a little board on an easel in front of the musicians and the juggler.
  puppets: { w: 2.2, h: 0.4, y: 3.45, z: 0.83 },
  music: { w: 1.3, h: 0.4, y: 0.95, z: 0.98 },
  juggler: { w: 1.3, h: 0.4, y: 0.62, z: 1.26 },
};

type VendorKindName = "kiosk" | "icecream" | "flowercart" | "puppets" | "music" | "juggler";

function easel(m: Mesher, sg: { w: number; h: number; y: number; z: number }) {
  for (const x of [-sg.w / 2 + 0.1, sg.w / 2 - 0.1]) m.block(0.07, sg.y + sg.h / 2 + 0.1, 0.07, WOOD_DARK, [x, (sg.y + sg.h / 2 + 0.1) / 2, sg.z - 0.12], [0.12, 0, 0]);
  m.box(sg.w + 0.16, sg.h + 0.14, 0.07, WOOD_DARK, [0, sg.y, sg.z - 0.06], [0, 0, 0], 0.03);
  m.block(sg.w + 0.04, sg.h + 0.02, 0.04, CREAM, [0, sg.y, sg.z - 0.02]);
}

/** The three ring-road shows (D-089): a puppet theatre, street musicians and a juggler, in the same local frame as a stand. */
function showGeometry(m: Mesher, v: { kind: VendorKindName; color: string; seller: Look }, seed: number): void {
  const accent = v.color;
  if (v.kind === "puppets") {
    // A striped booth with a stage window, red curtains, a pointed pediment with a flag, and two puppets on stage.
    const w = 2.8;
    const d = 1.5;
    for (let k = 0; k < 6; k++) {
      const x = -w / 2 + (w / 6) * (k + 0.5);
      m.block(w / 6 + 0.005, 2.2, d, k % 2 === 0 ? accent : CREAM, [x, 1.1, 0]);
    }
    for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) m.block(0.4, 1.0, d, k2(accent), [x, 2.7, 0]);
    m.block(w, 0.12, d + 0.1, WOOD_DARK, [0, 2.22, 0.02]);
    m.block(w - 0.8, 0.9, 0.05, "#2B1E3A", [0, 2.72, -0.3]);
    for (const s of [-1, 1]) m.box(0.5, 1.0, 0.1, "#C8323A", [s * (w / 2 - 0.62), 2.72, d / 2 - 0.02], [0, 0, s * 0.08], 0.04);
    m.block(w + 0.1, 0.5, d + 0.1, WOOD, [0, 3.45, 0]);
    m.cyl(0, 2.0, 0.9, accent, [0, 4.15, 0], [0, Math.PI / 4, 0], 4);
    m.block(0.05, 0.8, 0.05, WOOD_DARK, [0, 4.9, 0]);
    m.block(0.5, 0.3, 0.03, "#FFD23A", [0.26, 5.15, 0]);
    const heads = ["#FFD23A", "#FF8FB5", "#8FD3FF"];
    for (const [x, k] of [[-0.45, 0], [0.4, 1]] as const) {
      m.box(0.36, 0.42, 0.3, heads[(seed + k + 1) % 3], [x, 2.45, 0.2], [0, 0, k ? -0.2 : 0.2], 0.1);
      m.ball(0.2, SKIN, [x, 2.85, 0.2]);
      m.bead(0.2, heads[(seed + k) % 3], [x, 3.0, 0.2], [1, 0.6, 1]);
    }
  } else if (v.kind === "music") {
    // A drummer and an accordion player on a little rug, an open case for coins, and music on a stand.
    m.cyl(1.5, 1.5, 0.04, shade(accent, -0.1), [0, 0.02, -0.1], [0, 0, 0], 18);
    m.cyl(1.2, 1.2, 0.045, CREAM, [0, 0.03, -0.1], [0, 0, 0], 18);
    addPerson(m, -0.8, -0.2, 1, v.seller, {});
    m.cyl(0.42, 0.42, 0.5, "#C8323A", [-0.8, 1.15, 0.35], [Math.PI / 2, 0, 0], 12);
    m.cyl(0.43, 0.43, 0.06, CREAM, [-0.8, 1.15, 0.62], [Math.PI / 2, 0, 0], 12);
    const second = { shirt: shade(accent, -0.35), hat: v.seller.hair, hair: v.seller.hair };
    addPerson(m, 0.8, -0.2, 1, second, {});
    for (let k = 0; k < 5; k++) m.block(0.1, 0.5, 0.42, k % 2 ? CREAM : "#2B2018", [0.55 + k * 0.1, 1.35, 0.32], [0, 0, (k - 2) * 0.12]);
    m.box(0.3, 0.55, 0.45, "#C8323A", [0.32, 1.35, 0.32], [0, 0, 0], 0.05);
    m.box(0.3, 0.55, 0.45, "#C8323A", [1.12, 1.35, 0.32], [0, 0, 0], 0.05);
    m.box(0.9, 0.12, 0.5, WOOD_DARK, [0.1, 0.06, 0.7], [0, 0.2, 0], 0.03);
    m.block(0.8, 0.04, 0.42, "#B8402C", [0.1, 0.13, 0.7], [0, 0.2, 0]);
    for (let k = 0; k < 4; k++) m.cyl(0.05, 0.05, 0.02, "#FFD23A", [-0.1 + k * 0.12, 0.16, 0.65 + (k % 2) * 0.08], [0, 0, 0], 8);
  } else {
    // A juggler on a round striped stage, three balls and a club in the air.
    for (let k = 0; k < 8; k++) m.cyl(1.0, 1.0, 0.3, k % 2 ? accent : CREAM, [0, 0.15, -0.1], [0, (k * Math.PI) / 4, 0], 3);
    m.cyl(1.02, 1.02, 0.06, WOOD_DARK, [0, 0.32, -0.1], [0, 0, 0], 16);
    addPerson(m, 0, -0.1, 1, v.seller, { y: 0.32 });
    for (const s of [-1, 1]) m.box(0.1, 0.5, 0.1, v.seller.shirt, [s * 0.4, 2.2, 0.2], [0.2, 0, s * -0.6], 0.04);
    const balls = ["#FF3B30", "#FFD23A", "#43B0F0"];
    for (let k = 0; k < 3; k++) {
      const a = Math.PI * (0.2 + k * 0.3);
      m.ball(0.17, balls[(seed + k) % 3], [Math.cos(a) * 0.7, 3.4 + Math.sin(a) * 0.55, 0.35]);
    }
    m.cyl(0.05, 0.12, 0.6, "#FFFFFF", [0.15, 4.15, 0.35], [0, 0, 0.8], 8);
  }
}

const k2 = (c: string) => shade(c, -0.25);

/** A street vendor's stand with its seller, in its local frame (front +z faces the street). */
export function vendorGeometry(v: { kind: VendorKindName; trade: Trade; color: string; seller: Look; folderId: string }): BufferGeometry {
  const m = new Mesher({ lite: true });
  const seed = hash32(v.folderId + v.kind);
  if (v.kind === "puppets" || v.kind === "music" || v.kind === "juggler") {
    showGeometry(m, v, seed);
    const sg = VENDOR_SIGN[v.kind];
    if (v.kind === "puppets") {
      m.box(sg.w + 0.18, sg.h + 0.16, 0.08, WOOD_DARK, [0, sg.y, sg.z - 0.06], [0, 0, 0], 0.03);
      m.block(sg.w + 0.04, sg.h + 0.02, 0.04, CREAM, [0, sg.y, sg.z - 0.02]);
    } else easel(m, sg);
    return m.build();
  }
  if (v.kind === "kiosk") {
    const w = 3.4;
    const d = 2.0;
    const h = 3.9;
    const frontTop = 3.3;
    for (const x of [-w / 2 + 0.12, w / 2 - 0.12]) {
      m.box(0.18, frontTop, 0.18, WOOD_DARK, [x, frontTop / 2, d / 2 - 0.12], [0, 0, 0], 0.04);
      m.box(0.18, h, 0.18, WOOD_DARK, [x, h / 2, -d / 2 + 0.12], [0, 0, 0], 0.04);
    }
    const panel = shade(v.color, 0.2);
    m.box(w - 0.3, 1.3, 0.14, panel, [0, 0.67, d / 2 - 0.16], [0, 0, 0], 0.04);
    for (let k = 0; k < 3; k++) m.block(w - 0.4, 0.04, 0.02, shade(panel, -0.15), [0, 0.32 + k * 0.33, d / 2 - 0.08]);
    m.box(w - 0.2, 0.1, 0.84, WOOD, [0, 1.36, d / 2 - 0.45], [0, 0, 0], 0.03);
    const slope = Math.atan2(h - frontTop, d);
    const run = Math.hypot(d + 0.4, h - frontTop);
    for (let k = 0; k < 5; k++) {
      const x = -w / 2 - 0.1 + ((w + 0.2) / 5) * (k + 0.5);
      m.block((w + 0.2) / 5 + 0.005, 0.07, run, k % 2 === 0 ? v.color : CREAM, [x, (h + frontTop) / 2 + 0.05, 0.2], [slope, 0, 0]);
    }
    for (let k = 0; k < 10; k++) m.bead(0.16, Math.floor(k / 2) % 2 === 0 ? v.color : CREAM, [-w / 2 - 0.1 + ((w + 0.2) / 10) * (k + 0.5), frontTop - 0.06, d / 2 + 0.36], [1, 0.75, 0.35]);
    const sg = VENDOR_SIGN.kiosk;
    for (const x of [-sg.w / 2 + 0.25, sg.w / 2 - 0.25]) m.block(0.07, 0.45, 0.07, WOOD_DARK, [x, sg.y - sg.h / 2 - 0.08, sg.z - 0.1]);
    m.box(sg.w + 0.2, sg.h + 0.18, 0.09, WOOD_DARK, [0, sg.y, sg.z - 0.07], [0, 0, 0], 0.03);
    m.block(sg.w + 0.04, sg.h + 0.02, 0.04, CREAM, [0, sg.y, sg.z - 0.02]);
    goodsRow(m, v.trade, 1.41, d / 2 - 0.45, w - 0.6, seed, 4);
    addPerson(m, 0, -0.45, 1, v.seller, { apron: true, lean: true });
  } else if (v.kind === "icecream") {
    const bodyZ = 0.15;
    // A pastel cart on two wheels with a cream band, tubs of ice cream and cones on its lid, and a big striped umbrella.
    m.box(2.0, 1.0, 1.1, v.color, [0, 0.95, bodyZ], [0, 0, 0], 0.12);
    m.block(2.04, 0.18, 1.14, CREAM, [0, 1.25, bodyZ]);
    m.box(2.1, 0.1, 1.2, shade(v.color, -0.2), [0, 1.48, bodyZ], [0, 0, 0], 0.04);
    for (const x of [-1.08, 1.08]) {
      m.ring(0.42, 0.06, WOOD_DARK, [x, 0.45, bodyZ]);
      m.cyl(0.08, 0.08, 0.14, "#9AA0A8", [x, 0.45, bodyZ], [0, 0, Math.PI / 2], 8);
    }
    m.cyl(0.04, 0.04, 1.3, "#9AA0A8", [0, 1.35, bodyZ - 0.62], [0, 0, Math.PI / 2], 6);
    const scoops = ["#FFC8DD", "#FFF3C4", "#B9F0C8", "#8A5A3A", "#C9A8FF"];
    for (let k = 0; k < 3; k++) {
      const x = -0.55 + k * 0.55;
      m.cyl(0.2, 0.18, 0.18, "#F2F2F2", [x, 1.62, bodyZ + 0.1], [0, 0, 0], 10);
      m.bead(0.17, scoops[(seed + k) % scoops.length], [x, 1.74, bodyZ + 0.1], [1, 0.7, 1]);
    }
    for (let k = 0; k < 2; k++) {
      const x = -0.3 + k * 0.6;
      m.cyl(0.09, 0.0, 0.3, "#D9A65A", [x, 1.72, bodyZ - 0.32], [0, 0, 0], 8);
      m.bead(0.11, scoops[(seed + k + 3) % scoops.length], [x, 1.92, bodyZ - 0.32]);
    }
    m.cyl(0.05, 0.05, 2.6, "#9AA0A8", [0.75, 2.75, bodyZ - 0.35], [0, 0, 0], 6);
    m.cyl(0.08, 1.7, 0.6, v.color, [0.75, 4.1, bodyZ - 0.35], [0, 0, 0], 16);
    m.cyl(0.08, 1.2, 0.46, CREAM, [0.75, 4.18, bodyZ - 0.35], [0, 0, 0], 16);
    m.bead(0.12, CREAM, [0.75, 4.45, bodyZ - 0.35]);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      m.bead(0.15, k % 2 ? v.color : CREAM, [0.75 + Math.cos(a) * 1.66, 3.76, bodyZ - 0.35 + Math.sin(a) * 1.66], [1, 0.7, 1]);
    }
    addPerson(m, -0.2, -0.65, 1, v.seller, { apron: true });
  } else {
    // A wooden flower barrow: a tray of zinc buckets heaped with blooms, two big wheels, handles at the back, a name board on a stick.
    const trayZ = 0.25;
    m.box(2.3, 0.45, 1.3, WOOD, [0, 1.0, trayZ], [-0.08, 0, 0], 0.05);
    m.block(2.36, 0.08, 1.36, WOOD_DARK, [0, 1.22, trayZ], [-0.08, 0, 0]);
    for (const x of [-1.3, 1.3]) {
      m.ring(0.52, 0.06, WOOD_DARK, [x, 0.55, trayZ + 0.1]);
      for (let k = 0; k < 3; k++) m.block(0.05, 0.98, 0.05, WOOD_DARK, [x, 0.55, trayZ + 0.1], [(k * Math.PI) / 3, 0, 0]);
    }
    for (const x of [-0.8, 0.8]) {
      m.block(0.07, 0.07, 0.9, WOOD_DARK, [x, 1.0, trayZ - 1.0]);
      m.block(0.08, 0.75, 0.08, WOOD_DARK, [x, 0.4, trayZ - 0.55]);
    }
    const blooms = ["#FF8FB5", "#FFD23A", "#B48CF0", "#FF6B5A", "#FFFFFF", "#FF9A1F"];
    for (let k = 0; k < 6; k++) {
      const x = -0.72 + (k % 3) * 0.72;
      const z = trayZ - 0.28 + Math.floor(k / 3) * 0.56;
      const y = 1.3 + (k < 3 ? 0.05 : -0.04);
      m.cyl(0.24, 0.2, 0.42, "#A9B3BC", [x, y + 0.2, z], [0, 0, 0], 10);
      m.bead(0.26, "#3FAE4A", [x, y + 0.48, z], [1, 0.6, 1]);
      m.flower(0.11, blooms[(seed + k) % blooms.length], [x, y + 0.68, z], 0.12);
      for (let b = 0; b < 4; b++) m.flower(0.09, blooms[(seed + k) % blooms.length], [x + Math.cos(b * 1.57 + 0.4) * 0.15, y + 0.6, z + Math.sin(b * 1.57 + 0.4) * 0.15], 0.06, b);
    }
    const sg = VENDOR_SIGN.flowercart;
    m.block(0.07, sg.y, 0.07, WOOD_DARK, [sg.w / 2 + 0.05, sg.y / 2, sg.z - 0.1]);
    m.box(sg.w + 0.18, sg.h + 0.16, 0.08, WOOD_DARK, [0, sg.y, sg.z - 0.06], [0, 0, 0], 0.03);
    m.block(sg.w + 0.04, sg.h + 0.02, 0.04, CREAM, [0, sg.y, sg.z - 0.02]);
    addPerson(m, 0, -0.95, 1, v.seller, { apron: true });
  }
  return m.build();
}

/** A shopper on their own, facing +z (the layer turns them to face the stand). */
export function shopperGeometry(look: Look): BufferGeometry {
  const m = new Mesher({ lite: true });
  addPerson(m, 0, 0, 1, look, { lean: false });
  return m.build();
}

/**
 * A raised bed in the middle of the square (D-108): a low ring of kerb stone round lawn and dark soil. A sculpture's bed is a stone
 * plinth instead (the sculpture brings its own flower bed). Local frame, centred on the bed, radius r.
 */
export function bedGeometry(r: number, kind: "sculpture" | "tree" | "flowers"): BufferGeometry {
  const m = new Mesher();
  const seg = Math.max(18, Math.round(r * 8));
  if (kind === "sculpture") {
    m.cyl(r, r + 0.1, 0.22, "#BFB29C", [0, 0.11, 0], [0, 0, 0], seg);
    m.cyl(r - 0.3, r - 0.3, 0.04, "#DCCFB6", [0, 0.24, 0], [0, 0, 0], seg);
    return m.build();
  }
  // A kyari (D-116): an edge of bricks set on end round the bed, alternating two reds and leaning out a little, and the bed inside
  // kept low (soil for flowers, grass under a tree) so what is planted in it stands clear of the edge.
  const n = Math.max(12, Math.round((2 * Math.PI * r) / 0.55));
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const rr = r - 0.1;
    m.box((2 * Math.PI * rr) / n - 0.05, 0.34, 0.2, k % 2 ? "#9E4A33" : "#B5553A", [Math.cos(a) * rr, 0.17, Math.sin(a) * rr], [0.12, -a - Math.PI / 2, 0], 0.03);
  }
  m.cyl(r - 0.18, r - 0.18, 0.1, kind === "tree" ? "#7DBB5A" : "#5E3F2A", [0, 0.05, 0], [0, 0, 0], seg);
  if (kind === "tree") m.cyl(1.1, 1.1, 0.12, "#5E3F2A", [0, 0.06, 0], [0, 0, 0], 16);
  else m.ball(r - 0.4, "#6A4730", [0, 0.1, 0], [1, 0.06, 1]);
  return m.build();
}
