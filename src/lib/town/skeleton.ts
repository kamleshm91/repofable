import { round3 } from "../layout/random";
import type { RoadClass, RoadEdge, RoadNode, TownBlock } from "./types";
import { STAIRS_ABOVE } from "./terrain";

/*
 * The road skeleton is planned from the repo size only (D-052). A boulevard runs from the beach promenade north to the bell-tower
 * square; an outer ring and the promenade close the town; arterials every third street; lanes between. Every junction is a graph
 * node and every stretch between two nodes is one edge, so the graph is planar by construction and the only degree-1 nodes would be
 * designed dead ends (there are none).
 */

export const BLOCK_W = 76; // land between the road corridors, east-west
export const BLOCK_H = 60; // north-south

export interface RoadSpec {
  cls: RoadClass;
  width: number;
  sidewalk: number;
}
export const SPEC: Record<Exclude<RoadClass, "path">, RoadSpec> = {
  boulevard: { cls: "boulevard", width: 9, sidewalk: 2.5 },
  ring: { cls: "ring", width: 7, sidewalk: 1.8 },
  arterial: { cls: "arterial", width: 6, sidewalk: 1.5 },
  lane: { cls: "lane", width: 4, sidewalk: 1.2 },
  promenade: { cls: "promenade", width: 8, sidewalk: 3.5 },
};
export const corridorHalf = (s: RoadSpec): number => s.width / 2 + s.sidewalk;

export interface Skeleton {
  cols: number;
  rows: number;
  plazaRow: number;
  /** Street center lines: vertical streets by index j = -cols/2 .. cols/2, horizontal streets by i = 0 .. rows. */
  xs: number[];
  zs: number[];
  vSpec: RoadSpec[];
  hSpec: RoadSpec[];
  nodes: RoadNode[];
  edges: RoadEdge[];
  blocks: TownBlock[];
  plaza: { x0: number; z0: number; x1: number; z1: number; cx: number; cz: number };
}

const vClass = (j: number, cols: number): RoadSpec => (j === 0 ? SPEC.boulevard : Math.abs(j) === cols / 2 ? SPEC.ring : Math.abs(j) % 3 === 0 ? SPEC.arterial : SPEC.lane);
const hClass = (i: number, rows: number): RoadSpec => (i === rows ? SPEC.promenade : i === 0 ? SPEC.ring : i % 3 === 0 ? SPEC.arterial : SPEC.lane);

/** `plazaRow` is the row of blocks that holds the market square; rows above it climb the hill, rows below run down to the beach. */
export function buildSkeleton(cols: number, rows: number, heightAt: (x: number, z: number) => number, plazaRow = 0): Skeleton {
  const half = cols / 2;
  const vSpec: RoadSpec[] = [];
  for (let j = -half; j <= half; j++) vSpec.push(vClass(j, cols));
  const hSpec: RoadSpec[] = [];
  for (let i = 0; i <= rows; i++) hSpec.push(hClass(i, rows));

  // center lines: x = 0 is the boulevard
  const xs: number[] = new Array(cols + 1).fill(0);
  for (let k = half + 1; k <= cols; k++) xs[k] = xs[k - 1] + corridorHalf(vSpec[k - 1]) + BLOCK_W + corridorHalf(vSpec[k]);
  for (let k = half - 1; k >= 0; k--) xs[k] = xs[k + 1] - corridorHalf(vSpec[k + 1]) - BLOCK_W - corridorHalf(vSpec[k]);
  // z grows to the south: the top ring is z = 0 at first, then everything is shifted so that the promenade sits at a round number
  const zs: number[] = [0];
  for (let i = 1; i <= rows; i++) zs.push(zs[i - 1] + corridorHalf(hSpec[i - 1]) + BLOCK_H + corridorHalf(hSpec[i]));
  const xj = (j: number) => xs[j + half];

  // ---- nodes: one per crossing, except where the plaza swallows the boulevard (row 0, between the top ring and street 1)
  const nodes: RoadNode[] = [];
  const nodeId = (j: number, i: number) => `n${j}_${i}`;
  for (let j = -half; j <= half; j++) for (let i = 0; i <= rows; i++) nodes.push({ id: nodeId(j, i), x: round3(xj(j)), z: round3(zs[i]) });
  const nodeAt = new Map(nodes.map((n) => [n.id, n]));

  const edges: RoadEdge[] = [];
  const addEdge = (cls: RoadClass, spec: RoadSpec, a: string, b: string, id: string) => {
    const A = nodeAt.get(a)!;
    const B = nodeAt.get(b)!;
    const len = Math.hypot(B.x - A.x, B.z - A.z);
    // steepest 8 m stretch along the edge: one steep part makes the whole street stairs (D-056)
    let slope = 0;
    for (let t = 0; t + 8 <= len + 1e-6; t += 4) {
      const p = (d: number) => heightAt(A.x + ((B.x - A.x) * d) / len, A.z + ((B.z - A.z) * d) / len);
      slope = Math.max(slope, Math.abs(p(t + 8) - p(t)) / 8);
    }
    edges.push({ id, cls, a, b, pa: { x: A.x, z: A.z }, pb: { x: B.x, z: B.z }, width: spec.width, sidewalk: spec.sidewalk, stairs: slope > STAIRS_ABOVE, slope: round3(slope) });
  };
  // vertical streets (north-south); the boulevard skips row 0, the plaza is there
  for (let j = -half; j <= half; j++) {
    for (let i = 0; i < rows; i++) {
      if (j === 0 && i === plazaRow) continue;
      addEdge(vSpec[j + half].cls, vSpec[j + half], nodeId(j, i), nodeId(j, i + 1), `v${j}_${i}`);
    }
  }
  // horizontal streets (east-west)
  for (let i = 0; i <= rows; i++) {
    for (let j = -half; j < half; j++) addEdge(hSpec[i].cls, hSpec[i], nodeId(j, i), nodeId(j + 1, i), `h${i}_${j}`);
  }
  // the boulevard's top node (0, 0) lies on the top ring and is no junction of the boulevard; drop the node only if unused
  const used = new Set<string>();
  for (const e of edges) {
    used.add(e.a);
    used.add(e.b);
  }

  // ---- blocks: the cell between vertical streets c and c+1, horizontal streets r and r+1
  const blocks: TownBlock[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = -half; c < half; c++) {
      const x0 = xj(c) + corridorHalf(vSpec[c + half]);
      const x1 = xj(c + 1) - corridorHalf(vSpec[c + 1 + half]);
      const z0 = zs[r] + corridorHalf(hSpec[r]);
      const z1 = zs[r + 1] - corridorHalf(hSpec[r + 1]);
      const plaza = r === plazaRow && (c === -1 || c === 0);
      blocks.push({ id: `b${c}_${r}`, col: c, row: r, x0: round3(x0), z0: round3(z0), x1: round3(x1), z1: round3(z1), kind: plaza ? "plaza" : "plots", districts: [] });
    }
  }
  const pw = blocks.find((b) => b.col === -1 && b.row === plazaRow)!;
  const pe = blocks.find((b) => b.col === 0 && b.row === plazaRow)!;
  const bw = xj(0) - pw.x0; // the boulevard's corridor belongs to the plaza in row 0
  void bw;
  const plaza = { x0: pw.x0, z0: pw.z0, x1: pe.x1, z1: pw.z1, cx: 0, cz: (pw.z0 + pw.z1) / 2 };
  return { cols, rows, plazaRow, xs, zs, vSpec, hSpec, nodes: nodes.filter((n) => used.has(n.id)), edges, blocks, plaza };
}
