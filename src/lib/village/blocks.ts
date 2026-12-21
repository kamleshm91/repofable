import { PLOT, STREET } from "../scale/bible";
import type { Pt } from "../audit/geometry";
import { hash32 } from "../layout/random";
import { compareStrings } from "../layout/sort";
import { classifyFile, type BuildingSpec } from "./classify";
import type { DistrictCharacter, FileNode, FolderNode } from "@/types";

/*
 * Block layout in local coordinates: a neighbourhood is a TRUNK street running along +z from its entrance at (0, 0),
 * with house plots on both sides, then side LANES crossing the trunk where sub-neighbourhoods hang (each child has its own trunk
 * starting on the lane). Every block reports a bounding rectangle x in [xMin, xMax], z in [0, length], and siblings are packed
 * into disjoint rectangles with a gap, so nothing can overlap by construction. The occupancy grid and the audit prove it.
 */

export type StreetKind = "main" | "lane";
export const VERGE = 1.2; // paved or gravel verge between the carriageway and the plot, when the street has no sidewalk
export const START_Z = 8; // first plot starts this far from the lane the trunk leaves
export const TRUNK_CAP = 12; // plots on a trunk before the rest of a folder's files go to side rows
export const ROW_CAP = 14;
export const GAP_TOP = 8; // buffer between top-level neighbourhoods (scale bible: 6 to 10 m)
export const GAP_SUB = 6;

export const streetHalf = (k: StreetKind): number => (k === "main" ? STREET.main.carriageway : STREET.lane.carriageway) / 2;
export const streetSidewalk = (k: StreetKind): number => (k === "main" ? STREET.main.sidewalk : STREET.lane.sidewalk);
export const streetEdge = (k: StreetKind): number => streetHalf(k) + Math.max(streetSidewalk(k), VERGE);
/** Distance from a street's center to the outer edge of its paved or verge corridor. */
export const corridorHalf = (k: StreetKind): number => streetEdge(k);

export interface Item {
  id: string;
  folderId: string;
  spec: BuildingSpec;
  frontage: number;
  depth: number;
  entry?: boolean;
}

export interface PlacedPlot {
  item: Item;
  side: 1 | -1;
  /** Building center and rotation, local. */
  bx: number;
  bz: number;
  theta: number;
  /** Plot rectangle center and size (w along the street), same rotation. */
  px: number;
  pz: number;
  pw: number;
  pl: number;
  doorFrom: Pt;
  doorTo: Pt;
}

export interface Row {
  z: number;
  x0: number;
  x1: number;
  kind: StreetKind;
  children: Array<{ block: Block; x: number }>;
}

export interface Block {
  id: string;
  name: string;
  folderId: string | null;
  path: string;
  level: number;
  virtual: boolean;
  kind: StreetKind;
  xMin: number;
  xMax: number;
  length: number;
  trunkEnd: number;
  plots: PlacedPlot[];
  rows: Row[];
  character: DistrictCharacter;
}

export function characterOf(name: string): DistrictCharacter {
  const n = name.toLowerCase();
  if (/^(src|app|lib|source|packages?|components?|pages?|views?|core)$/.test(n)) return "shopfront";
  if (/^(tests?|spec|specs|__tests__|e2e|scripts?|tools?|bench|build)$/.test(n)) return "workshop";
  if (/^(docs?|documentation|examples?|samples?|guide|wiki)$/.test(n)) return "library";
  if (/^(config|configs?|\.github|\.?config|deploy|infra|docker|k8s|ops)$/.test(n)) return "farm";
  if (/^(assets?|public|static|images?|media|resources|data|fixtures?)$/.test(n)) return "market";
  return "residential";
}

export function makeItem(node: FileNode | FolderNode, isEntry: boolean): Item {
  const spec = classifyFile(node, isEntry);
  return {
    id: node.id,
    folderId: "",
    spec,
    frontage: spec.w + 2 * PLOT.sideYard,
    depth: spec.l + PLOT.setback + PLOT.backYard,
    entry: isEntry,
  };
}

export interface TrunkResult {
  plots: PlacedPlot[];
  endZ: number;
  extent: { left: number; right: number };
}

/** House plots on both sides of a trunk street running along +z. Houses are in file-path order, like house numbers. */
export function trunkPlots(items: readonly Item[], kind: StreetKind, startZ = START_Z): TrunkResult {
  const hw = streetHalf(kind);
  const edge = streetEdge(kind);
  const cursor = { 1: startZ, "-1": startZ } as Record<string, number>;
  const depth = { 1: 0, "-1": 0 } as Record<string, number>;
  const plots: PlacedPlot[] = [];
  for (const item of items) {
    const side: 1 | -1 = cursor["1"] <= cursor["-1"] ? 1 : -1;
    const z0 = cursor[String(side)];
    cursor[String(side)] += item.frontage;
    depth[String(side)] = Math.max(depth[String(side)], item.depth);
    const cz = z0 + item.frontage / 2;
    const wallX = side * (edge + PLOT.setback);
    plots.push({
      item,
      side,
      bx: wallX + side * (item.spec.l / 2),
      bz: cz,
      theta: (-side * Math.PI) / 2,
      px: side * (edge + item.depth / 2),
      pz: cz,
      pw: item.frontage,
      pl: item.depth,
      doorFrom: { x: wallX - side * 1, z: cz },
      doorTo: { x: side * hw, z: cz },
    });
  }
  return {
    plots,
    endZ: Math.max(cursor["1"], cursor["-1"]),
    extent: { left: edge + depth["-1"], right: edge + depth["1"] },
  };
}

interface PackConfig {
  startZ: number;
  kind: StreetKind;
  /** Kind of the side lanes (a top-level neighbourhood's lanes are narrower than the High Street's). */
  rowKind: StreetKind;
  level: number;
  /** Forbidden x intervals (the river and its banks), local coordinates. */
  bands: ReadonlyArray<readonly [number, number]>;
  targetWidth: number;
}

export interface PackResult {
  rows: Row[];
  xMin: number;
  xMax: number;
  endZ: number;
}

/** Packs child blocks in rows along lanes that cross the trunk. Biggest first, nearest the trunk. */
export function packRows(children: readonly Block[], cfg: PackConfig): PackResult {
  const gapX = cfg.level <= 0 ? GAP_TOP : GAP_SUB;
  const clear = streetEdge(cfg.kind) + 4;
  const gapZ = gapX + corridorHalf(cfg.rowKind);
  const sorted = [...children].sort((a, b) => (b.xMax - b.xMin) * b.length - (a.xMax - a.xMin) * a.length || compareStrings(a.id, b.id));
  interface Acc {
    items: Array<{ block: Block; x: number }>;
    cl: number;
    cr: number;
    ul: number;
    ur: number;
    maxL: number;
  }
  const fresh = (): Acc => ({ items: [], cl: -clear, cr: clear, ul: 0, ur: 0, maxL: 0 });
  const rowsAcc: Acc[] = [];
  let cur = fresh();
  const skipBands = (left: number, right: number, dir: -1 | 1): [number, number] => {
    const w = right - left;
    for (let guard = 0; guard < 8; guard++) {
      const hit = cfg.bands.find(([a, b]) => left < b && right > a);
      if (!hit) break;
      if (dir < 0) {
        right = hit[0] - gapX;
        left = right - w;
      } else {
        left = hit[1] + gapX;
        right = left + w;
      }
    }
    return [left, right];
  };
  for (const c of sorted) {
    const w = c.xMax - c.xMin;
    if (cur.items.length > 0 && cur.ul + cur.ur + w + gapX > cfg.targetWidth) {
      rowsAcc.push(cur);
      cur = fresh();
    }
    if (cur.ul <= cur.ur) {
      const [left, right] = skipBands(cur.cl - w, cur.cl, -1);
      cur.items.push({ block: c, x: right - c.xMax });
      cur.cl = left - gapX;
      cur.ul += w + gapX;
    } else {
      const [left, right] = skipBands(cur.cr, cur.cr + w, 1);
      cur.items.push({ block: c, x: left - c.xMin });
      cur.cr = right + gapX;
      cur.ur += w + gapX;
    }
    cur.maxL = Math.max(cur.maxL, c.length);
  }
  if (cur.items.length > 0) rowsAcc.push(cur);

  const rows: Row[] = [];
  let z = cfg.startZ;
  let xMin = -clear;
  let xMax = clear;
  let endZ = cfg.startZ;
  for (const acc of rowsAcc) {
    const xs = acc.items.map((i) => i.x);
    rows.push({ z, x0: Math.min(0, ...xs), x1: Math.max(0, ...xs), kind: cfg.rowKind, children: acc.items });
    for (const i of acc.items) {
      xMin = Math.min(xMin, i.x + i.block.xMin);
      xMax = Math.max(xMax, i.x + i.block.xMax);
    }
    endZ = z + acc.maxL;
    z = endZ + gapZ;
  }
  return { rows, xMin, xMax, endZ };
}

/** Target row width: wide enough to look like a quarter, not a ribbon. */
export function targetWidth(children: readonly Block[]): number {
  const area = children.reduce((s, c) => s + (c.xMax - c.xMin) * c.length, 0);
  const widest = children.reduce((m, c) => Math.max(m, c.xMax - c.xMin), 0);
  return Math.max(widest * 2 + 16, Math.min(420, Math.sqrt(area) * 1.15));
}

function virtualBlock(items: Item[], id: string, name: string, level: number, path: string): Block {
  const kind: StreetKind = "lane";
  const t = trunkPlots(items, kind);
  const edge = streetEdge(kind);
  return {
    id,
    name,
    folderId: null,
    path,
    level,
    virtual: true,
    kind,
    xMin: -Math.max(t.extent.left, edge + 1),
    xMax: Math.max(t.extent.right, edge + 1),
    length: t.endZ + 2,
    trunkEnd: t.endZ,
    plots: t.plots,
    rows: [],
    character: "residential",
  };
}

export interface BlockContext {
  entryId: string | null;
  /** Called for the root's overflow only. */
  bands: (level: number) => ReadonlyArray<readonly [number, number]>;
}

/** Builds a folder's block (null when it holds no files). Level 1 is a top-level neighbourhood. */
export function buildBlock(folder: FolderNode, level: number, ctx: BlockContext): Block | null {
  const items: Item[] = [];
  const childFolders: FolderNode[] = [];
  for (const c of folder.children) {
    if (c.kind === "file") {
      if (c.id !== ctx.entryId) items.push({ ...makeItem(c, false), folderId: folder.id });
    } else if (c.synthetic) items.push({ ...makeItem(c, false), folderId: folder.id });
    else childFolders.push(c);
  }
  items.sort((a, b) => compareStrings(a.id, b.id));
  const kids = childFolders.map((f) => buildBlock(f, level + 1, ctx)).filter((b): b is Block => b !== null);
  if (items.length === 0 && kids.length === 0) return null;

  const kind: StreetKind = level === 1 ? "main" : "lane";
  const trunkItems = items.slice(0, TRUNK_CAP);
  const overflow = items.slice(TRUNK_CAP);
  const virtuals: Block[] = [];
  for (let i = 0; i < overflow.length; i += ROW_CAP) {
    const n = i / ROW_CAP + 1;
    virtuals.push(virtualBlock(overflow.slice(i, i + ROW_CAP), `${folder.id}#row${n}`, `${folder.name} row ${n}`, level + 1, folder.path));
  }
  return composeBlock({ id: folder.id, name: folder.name, folderId: folder.id, path: folder.path, level, kind, items: trunkItems, children: [...kids, ...virtuals], startZ: START_Z });
}

export function composeBlock(o: {
  id: string;
  name: string;
  folderId: string | null;
  path: string;
  level: number;
  kind: StreetKind;
  items: Item[];
  children: Block[];
  startZ: number;
  bands?: ReadonlyArray<readonly [number, number]>;
  rowStartZ?: number;
}): Block {
  const t = trunkPlots(o.items, o.kind, o.startZ);
  const edge = streetEdge(o.kind);
  let rows: Row[] = [];
  let xMin = -Math.max(t.extent.left, edge + 1);
  let xMax = Math.max(t.extent.right, edge + 1);
  let length = o.items.length ? t.endZ + PLOT.backYard : 0;
  let trunkEnd = o.items.length ? t.endZ : 0;
  if (o.children.length > 0) {
    const startZ = o.rowStartZ ?? (o.items.length ? t.endZ + 4 : 12);
    const packed = packRows(o.children, { startZ, kind: o.kind, rowKind: o.level === 0 ? "main" : "lane", level: o.level, bands: o.bands ?? [], targetWidth: targetWidth(o.children) });
    rows = packed.rows;
    xMin = Math.min(xMin, packed.xMin);
    xMax = Math.max(xMax, packed.xMax);
    length = Math.max(length, packed.endZ);
    trunkEnd = Math.max(trunkEnd, rows[rows.length - 1].z);
  }
  return {
    id: o.id,
    name: o.name,
    folderId: o.folderId,
    path: o.path,
    level: o.level,
    virtual: false,
    kind: o.kind,
    xMin,
    xMax,
    length: Math.max(length, trunkEnd + 2),
    trunkEnd: Math.max(trunkEnd, 1),
    plots: t.plots,
    rows,
    character: characterOf(o.name),
  };
}

export const seedOf = (id: string): number => hash32(id);
