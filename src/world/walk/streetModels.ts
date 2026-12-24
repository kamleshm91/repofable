import { type BufferGeometry } from "three";
import type { Monument, MonumentKind } from "../monumentPlan";
import { MONUMENT_R } from "../monumentPlan";
import type { SignRect } from "./signAtlas";
import { shade } from "./marketModels";
import { Mesher } from "./vehicles/builder";

/*
 * Street furniture of the junctions (D-089) in the town's chunky painted style: a traffic-light pole and the crossroads monuments.
 * Local frame: front is +z. A light's lamps face +z (along the arm, toward the traffic coming in); a monument's plaque faces +z (the
 * junction).
 */

const POLE = "#3E7C82";
const POLE_DARK = "#2F5D62";
const HEAD = "#2E4F45";
const YELLOW = "#FFD23A";
const STONE = "#E6DCCB";
const STONE_DARK = "#C9BBA4";
const SOIL = "#6B4A2E";
const LEAF = "#3FAE4A";
const CREAM = "#FFF3D6";
const GOLD = "#E0B04A";
const WATER = "#7FD0F0";

/** Heights of the red, amber and green lamps (top to bottom), and how far in front of the pole they sit. */
export const LAMP_Y = [4.95, 4.25, 3.55] as const;
export const LAMP_Z = 0.3;
export const LAMP_R = 0.25;

/** A traffic-light pole: painted post with a yellow band and a push button, a dark head on a yellow backboard, visors over the lamps. */
export function trafficLightGeometry(): BufferGeometry {
  const m = new Mesher({ lite: true });
  m.box(0.6, 0.35, 0.6, POLE_DARK, [0, 0.17, 0], [0, 0, 0], 0.08);
  m.cyl(0.13, 0.15, 4.7, POLE, [0, 2.6, 0], [0, 0, 0], 10);
  m.cyl(0.16, 0.16, 0.28, YELLOW, [0, 1.0, 0], [0, 0, 0], 10);
  m.box(0.3, 0.4, 0.22, YELLOW, [0, 1.4, 0.16], [0, 0, 0], 0.05);
  m.bead(0.07, "#E0602C", [0, 1.45, 0.29]);
  m.box(1.08, 2.45, 0.1, YELLOW, [0, 4.25, -0.32], [0, 0, 0], 0.04);
  m.box(0.8, 2.15, 0.56, HEAD, [0, 4.25, 0], [0, 0, 0], 0.1);
  m.box(0.86, 0.12, 0.62, POLE_DARK, [0, 5.38, 0], [0, 0, 0], 0.04);
  for (const y of LAMP_Y) {
    m.block(0.64, 0.07, 0.42, HEAD, [0, y + 0.31, 0.44], [-0.15, 0, 0]);
    m.cyl(0.29, 0.29, 0.05, "#1C2B26", [0, y, 0.27], [Math.PI / 2, 0, 0], 12);
  }
  return m.build();
}

/** The plaque's text area of each monument kind (the layer paints the folder name there). */
export const PLAQUE: Record<MonumentKind, SignRect> = {
  statue: { w: 1.0, h: 0.36, y: 1.5, z: 0.63 },
  obelisk: { w: 1.1, h: 0.34, y: 0.75, z: 0.78 },
  clock: { w: 0.9, h: 0.3, y: 0.85, z: 0.58 },
  fountain: { w: 1.2, h: 0.36, y: 0.72, z: 2.04 },
};

/** The monument's kyari (D-116): a stone ring with a brick coping, soil, and a band of leafy plants in flower all the way round. */
function bed(m: Mesher, seed: number) {
  m.cyl(MONUMENT_R, MONUMENT_R + 0.08, 0.36, STONE_DARK, [0, 0.18, 0], [0, 0, 0], 20);
  const bricks = 22;
  for (let k = 0; k < bricks; k++) {
    const a = (k / bricks) * Math.PI * 2;
    m.block((2 * Math.PI * (MONUMENT_R - 0.06)) / bricks - 0.05, 0.08, 0.2, k % 2 ? "#9E4A33" : "#B5553A", [Math.cos(a) * (MONUMENT_R - 0.06), 0.4, Math.sin(a) * (MONUMENT_R - 0.06)], [0, -a - Math.PI / 2, 0]);
  }
  m.cyl(MONUMENT_R - 0.18, MONUMENT_R - 0.18, 0.06, SOIL, [0, 0.37, 0], [0, 0, 0], 20);
  const blooms = ["#FF8FB5", "#FFD23A", "#B48CF0", "#FF6B5A", "#FFFFFF", "#FF9A1F"];
  // Two colours for the whole bed, alternating plant by plant, so the band reads as planted.
  const c0 = blooms[seed % blooms.length];
  const c1 = blooms[(seed + 3) % blooms.length];
  const n = 18;
  const r = MONUMENT_R - 0.5;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    m.bead(0.2, k % 2 ? LEAF : "#5FB84A", [x, 0.47, z], [1.2, 0.55, 1.2]);
    m.flower(0.11, k % 2 ? c0 : c1, [x, 0.66, z], 0.2, a);
    m.flower(0.085, k % 2 ? c1 : c0, [Math.cos(a + 0.17) * (r + 0.18), 0.56, Math.sin(a + 0.17) * (r + 0.18)], 0.12, a + 1);
  }
}

function plaque(m: Mesher, r: SignRect) {
  m.block(r.w + 0.16, r.h + 0.14, 0.06, shade(GOLD, -0.35), [0, r.y, r.z - 0.04]);
  m.block(r.w + 0.04, r.h + 0.02, 0.04, CREAM, [0, r.y, r.z - 0.015]);
}

/** A crossroads monument on its flower bed. */
export function monumentGeometry(mo: Monument, seed: number): BufferGeometry {
  const m = new Mesher({ lite: true });
  bed(m, seed);
  const accent = mo.color;
  if (mo.kind === "statue") {
    m.box(1.7, 0.4, 1.7, STONE_DARK, [0, 0.6, 0], [0, 0, 0], 0.06);
    m.box(1.2, 1.6, 1.2, STONE, [0, 1.6, 0], [0, 0, 0], 0.08);
    m.box(1.45, 0.22, 1.45, STONE_DARK, [0, 2.5, 0], [0, 0, 0], 0.05);
    // A founder in bronze: one hand raised, a book under the other arm.
    const y = 2.61;
    const bronze = accent;
    for (const s of [-1, 1]) m.box(0.3, 0.95, 0.34, shade(bronze, -0.15), [s * 0.2, y + 0.48, 0], [0, 0, 0], 0.1);
    m.box(0.8, 0.95, 0.55, bronze, [0, y + 1.4, 0], [0, 0, 0], 0.2);
    m.box(0.95, 0.75, 0.6, bronze, [0, y + 1.1, 0], [0, 0, 0], 0.2);
    m.ball(0.38, shade(bronze, 0.1), [0, y + 2.15, 0.02]);
    m.box(0.22, 0.95, 0.24, bronze, [0.52, y + 2.0, 0.05], [0, 0, -0.35], 0.08);
    m.box(0.22, 0.75, 0.24, bronze, [-0.5, y + 1.25, 0.1], [0.3, 0, 0.2], 0.08);
    m.box(0.5, 0.62, 0.14, shade(bronze, -0.3), [-0.55, y + 1.05, 0.3], [0, 0.3, 0.1], 0.04);
  } else if (mo.kind === "obelisk") {
    m.box(1.6, 0.7, 1.6, STONE_DARK, [0, 0.7, 0], [0, 0, 0], 0.06);
    m.box(1.15, 0.3, 1.15, STONE, [0, 1.2, 0], [0, 0, 0], 0.05);
    m.cyl(0.36, 0.62, 5.0, shade(accent, 0.55), [0, 3.85, 0], [0, Math.PI / 4, 0], 4);
    m.cyl(0.0, 0.37, 0.7, GOLD, [0, 6.7, 0], [0, Math.PI / 4, 0], 4);
    for (let k = 0; k < 3; k++) m.cyl(0.62 - k * 0.07, 0.62 - k * 0.07, 0.08, GOLD, [0, 1.9 + k * 1.3, 0], [0, Math.PI / 4, 0], 4);
  } else if (mo.kind === "clock") {
    m.box(1.15, 0.9, 1.15, STONE, [0, 0.85, 0], [0, 0, 0], 0.08);
    m.cyl(0.32, 0.4, 3.0, accent, [0, 2.8, 0], [0, 0, 0], 12);
    m.cyl(0.42, 0.42, 0.16, GOLD, [0, 1.4, 0], [0, 0, 0], 12);
    m.box(1.2, 1.2, 1.2, shade(accent, -0.2), [0, 4.85, 0], [0, 0, 0], 0.14);
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      const fx = Math.sin(a) * 0.61;
      const fz = Math.cos(a) * 0.61;
      m.cyl(0.46, 0.46, 0.05, CREAM, [fx, 4.85, fz], [Math.PI / 2, a, 0], 16);
      // Hands at ten past ten.
      m.block(0.06, 0.32, 0.03, "#2B2018", [fx + Math.cos(a) * 0.08, 4.97, fz - Math.sin(a) * 0.08], [0, a, 0.5]);
      m.block(0.05, 0.4, 0.03, "#2B2018", [fx - Math.cos(a) * 0.09, 4.99, fz + Math.sin(a) * 0.09], [0, a, -0.45]);
    }
    m.ball(0.75, accent, [0, 5.55, 0], [1, 0.55, 1]);
    m.bead(0.14, GOLD, [0, 6.05, 0]);
  } else {
    m.cyl(1.75, 1.55, 0.75, STONE, [0, 0.72, 0], [0, 0, 0], 18);
    m.cyl(1.55, 1.55, 0.05, WATER, [0, 1.08, 0], [0, 0, 0], 18);
    m.cyl(0.3, 0.45, 1.5, STONE_DARK, [0, 1.8, 0], [0, 0, 0], 10);
    m.cyl(0.85, 0.3, 0.35, STONE, [0, 2.6, 0], [0, 0, 0], 14);
    m.cyl(0.75, 0.75, 0.04, WATER, [0, 2.78, 0], [0, 0, 0], 14);
    m.cyl(0.07, 0.14, 0.9, shade(WATER, 0.3), [0, 3.2, 0], [0, 0, 0], 8);
    m.bead(0.16, shade(WATER, 0.45), [0, 3.68, 0]);
    // Its running water (the jet, the spill round the bowl, ripples) is drawn live by `FountainWater` (D-112), from MONUMENT_FOUNTAIN.
    // The plaque stands on a little stone stele at the front of the bed.
    m.box(1.45, 0.62, 0.16, STONE_DARK, [0, 0.66, PLAQUE.fountain.z - 0.12], [0, 0, 0], 0.04);
  }
  plaque(m, PLAQUE[mo.kind]);
  return m.build();
}
