import { hierarchy, treemap, treemapSquarify, type HierarchyRectangularNode } from "d3-hierarchy";
import type {
  DistrictLayout,
  FileNode,
  FolderNode,
  Landmark,
  LayoutModel,
  LotLayout,
  RepoModel,
  RoadSegment,
} from "@/types";
import { pickEntryPoint } from "./entry";
import { findPlazaCenter } from "./landmarks";
import { hash32, round3 } from "./random";
import { compareStrings } from "./sort";
import { rollColors } from "./colorRoll";
import { FLOOR_HEIGHT, planBuilding, type BuildingPlan } from "./style";

export interface LayoutOptions {
  /** Width over depth of the town. Defaults to 4:3. */
  aspect?: number;
}

/** Street width by folder depth of the folder whose children it separates. */
// Roomy streets (was 8/6/4.5/3.5): the courier is 2.4x scale, so old streets left no room for carts, walkers and the trike side by side.
const STREET_WIDTHS = [14, 10, 8, 6.5];
export const streetWidth = (depth: number): number => STREET_WIDTHS[Math.min(depth, STREET_WIDTHS.length - 1)];

const ITEM_GAP = 2; // block gap (1) plus a lot margin on both sides (2 x 0.5) around each building
const NEED_SLACK = 1.1; // treemap tiles are rarely a perfect fit for a building
const BLOCK_MARGIN = 1; // padding inside a block of lots (also between lots)
const LOT_MARGIN = 0.5; // clear ground between a building and the edge of its tile
// A building may shrink to fit its tile. Grow the town until nearly all buildings keep most of
// their intended footprint: the 5th-percentile area ratio must reach this.
const FIT_TARGET = 0.8;
const MAX_FIT_PASSES = 12;
// A building below this share of its intended area marks its block as starved: the block's
// requested area is boosted on the next pass.
const STARVED_BELOW = 0.4;
const BOOST_STEP = 1.5;
const MAX_BOOST = 16;
const MIN_LOT_SIDE = 0.05;
/** Share of its tile a building's footprint covers. The rest is yard, so houses do not touch. */
export const LOT_FILL = 0.62;
/** No house is drawn smaller than this on a side while its tile can hold it (the smallest footprint side is 4.5). */
export const MIN_FOOTPRINT_SIDE = 4.5;
/** A building may grow to fill a roomy tile, but not past this multiple of its intended side. */
const MAX_GROWTH = 1.8;
const EMPTY_TOWN = { width: 48, depth: 36 };

interface Item {
  id: string;
  plan: BuildingPlan;
  need: number;
}

/** A folder's own files and collections, laid out together as one block of lots. */
interface Block {
  folder: FolderNode;
  items: Item[];
  children: Block[];
  itemsNeed: number;
  need: number;
}

interface HNode {
  id: string;
  block: Block;
  /** Set on leaves only: the area requested for the folder's lots (base estimate times boost). */
  value?: number;
  base?: number;
  children?: HNode[];
}

type Placed = HierarchyRectangularNode<HNode>;

// ----------------------------------------------------------------- sizing

function makeItem(node: FileNode | FolderNode, isEntry: boolean): Item {
  const plan = planBuilding(node, isEntry);
  const w = plan.side * Math.sqrt(plan.aspect);
  const l = plan.side / Math.sqrt(plan.aspect);
  return { id: node.id, plan, need: (w + ITEM_GAP) * (l + ITEM_GAP) * NEED_SLACK };
}

function buildBlock(folder: FolderNode, entryId: string | null): Block {
  const items: Item[] = [];
  const children: Block[] = [];
  for (const child of folder.children) {
    if (child.kind === "file") items.push(makeItem(child, child.id === entryId));
    // A synthetic collection folder stands in for many files: it becomes one building.
    else if (child.synthetic) items.push(makeItem(child, false));
    else children.push(buildBlock(child, entryId));
  }
  const itemArea = items.reduce((s, i) => s + i.need, 0);
  // Estimated area including padding. The fit loop in layoutRepo corrects what this misses.
  const itemsNeed = items.length ? (Math.sqrt(itemArea) + 2 * BLOCK_MARGIN) ** 2 : 0;
  const childNeed = children.reduce((s, c) => s + c.need, 0);
  // Tiling k tiles in a square adds about sqrt(k) street widths to its side.
  const kids = children.length + (items.length > 0 ? 1 : 0);
  const need = (Math.sqrt(itemsNeed + childNeed) + streetWidth(folder.depth) * Math.sqrt(kids)) ** 2;
  return { folder, items, children, itemsNeed, need };
}

function buildHierarchy(block: Block): HNode {
  const kids: HNode[] = [];
  if (block.items.length > 0) {
    kids.push({ id: `${block.folder.id}#lots`, block, value: block.itemsNeed, base: block.itemsNeed });
  }
  for (const child of block.children) kids.push(buildHierarchy(child));
  return { id: block.folder.id, block, children: kids };
}

// -------------------------------------------------------------- treemaps

const byValueThenId = <T extends { value?: number; data: { id: string } }>(a: T, b: T) =>
  (b.value ?? 0) - (a.value ?? 0) || compareStrings(a.data.id, b.data.id);

function runTownTreemap(root: HNode, width: number, depth: number): Placed {
  const h = hierarchy<HNode>(root, (n) => n.children)
    .sum((n) => n.value ?? 0)
    .sort(byValueThenId);
  return treemap<HNode>()
    .size([width, depth])
    .tile(treemapSquarify)
    // d3 calls these with the parent node: the gap between its children, and its inner margin.
    .paddingInner((n) => streetWidth(n.depth))
    .paddingOuter((n) => streetWidth(n.depth) / 2)(h);
}

interface Town {
  root: Placed;
  width: number;
  depth: number;
  frame: Frame;
  lots: LotLayout[];
}

/**
 * Lays out the town, correcting the area estimate in buildBlock by measuring the result:
 * the whole town grows if buildings shrink broadly, and only the starved blocks grow if a
 * few are squeezed (squarified treemaps can leave thin slivers when sibling sizes differ a lot).
 */
function layTown(rootBlock: Block, aspect: number, entryId: string | null): Town {
  const hRoot = buildHierarchy(rootBlock);
  const leaves: HNode[] = [];
  const collect = (n: HNode) => (n.children ? n.children.forEach(collect) : leaves.push(n));
  collect(hRoot);

  const boost = new Map<string, number>();
  let area = rootBlock.need;
  let town: Town | null = null;
  for (let pass = 0; pass < MAX_FIT_PASSES; pass++) {
    for (const leaf of leaves) leaf.value = (leaf.base ?? 0) * (boost.get(leaf.id) ?? 1);
    const width = Math.sqrt(area * aspect);
    const depth = area / width;
    const root = runTownTreemap(hRoot, width, depth);
    const frame: Frame = { offsetX: width / 2, offsetZ: depth / 2 };
    const lots: LotLayout[] = [];
    const shrink: number[] = [];
    const starved = new Set<string>();
    for (const leaf of root.leaves()) placeLots(leaf, frame, entryId, lots, shrink, starved);
    town = { root, width, depth, frame, lots };

    shrink.sort((a, b) => a - b);
    const p5 = shrink[Math.floor(shrink.length * 0.05)] ?? 1;
    if (p5 >= FIT_TARGET && starved.size === 0) break;
    if (p5 < FIT_TARGET) area *= Math.min(2, (FIT_TARGET + 0.1) / Math.max(p5, 0.05));
    for (const id of starved) boost.set(id, Math.min(MAX_BOOST, (boost.get(id) ?? 1) * BOOST_STEP));
  }
  return town as Town;
}

// ---------------------------------------------------------------- output

interface Frame {
  offsetX: number;
  offsetZ: number;
}

/** Places one block's lots. `shrink` receives each building's area relative to its intended footprint. */
function placeLots(
  leaf: Placed,
  frame: Frame,
  entryId: string | null,
  lots: LotLayout[],
  shrink: number[],
  starved: Set<string>,
): void {
  const { block } = leaf.data;
  const rw = leaf.x1 - leaf.x0;
  const rl = leaf.y1 - leaf.y0;
  // Padding shrinks with the block, so a narrow block cannot be padded down to nothing.
  const margin = Math.min(BLOCK_MARGIN, Math.min(rw, rl) / 8);
  const inner = hierarchy<{ id: string; value?: number; item?: Item; children?: { id: string; value: number; item: Item }[] }>({
    id: "",
    children: block.items.map((item) => ({ id: item.id, value: item.need, item })),
  })
    .sum((n) => n.value ?? 0)
    .sort(byValueThenId);
  treemap<typeof inner.data>()
    .size([rw, rl])
    .tile(treemapSquarify)
    .paddingInner(margin)
    .paddingOuter(margin)(inner);

  const blockCenterZ = leaf.y0 + rl / 2;
  for (const cell of inner.leaves() as HierarchyRectangularNode<(typeof inner)["data"]>[]) {
    const item = cell.data.item as Item;
    const cw = cell.x1 - cell.x0;
    const cl = cell.y1 - cell.y0;
    let w = item.plan.side * Math.sqrt(item.plan.aspect);
    let l = item.plan.side / Math.sqrt(item.plan.aspect);
    // Orient the building like its tile, so a wide tile gets a wide building.
    if (cw < cl !== w < l) [w, l] = [l, w];
    // Fill the tile: grow or shrink the building until its footprint covers LOT_FILL of the tile,
    // within what fits (the building is centered, so it cannot overlap a neighbour or leave its
    // district), never below the minimum footprint and never past MAX_GROWTH times its intended size.
    const lotMargin = Math.min(LOT_MARGIN, Math.min(cw, cl) / 8);
    const availW = cw - 2 * lotMargin;
    const availL = cl - 2 * lotMargin;
    const fits = Math.min(availW / w, availL / l);
    // Measured against the intended size, as before: the fit loop reads this to grow starved blocks.
    const fitScale = Math.min(1, fits);
    shrink.push(fitScale * fitScale);
    if (fitScale * fitScale < STARVED_BELOW) starved.add(leaf.data.id);
    const wanted = Math.sqrt((LOT_FILL * cw * cl) / (w * l));
    const floor = MIN_FOOTPRINT_SIDE / Math.min(w, l);
    const scale = Math.min(fits, Math.max(floor, Math.min(wanted, MAX_GROWTH)));

    const cx = leaf.x0 + cell.x0 + cw / 2;
    const cz = leaf.y0 + cell.y0 + cl / 2;
    lots.push({
      fileId: item.id,
      folderId: block.folder.id,
      x: round3(cx - frame.offsetX),
      z: round3(cz - frame.offsetZ),
      width: Math.max(MIN_LOT_SIDE, round3(w * scale)),
      length: Math.max(MIN_LOT_SIDE, round3(l * scale)),
      height: round3(item.plan.style.floors * FLOOR_HEIGHT),
      // Streets run east-west, so doors face north or south, whichever is nearer.
      rotationY: cz < blockCenterZ ? round3(Math.PI) : 0,
      style: entryId === item.id ? { ...item.plan.style, archetype: "hall" } : item.plan.style,
    });
  }
}

function districtOf(node: Placed, frame: Frame): DistrictLayout {
  const { folder } = node.data.block;
  return {
    folderId: folder.id,
    path: folder.path,
    level: folder.depth,
    x: round3((node.x0 + node.x1) / 2 - frame.offsetX),
    z: round3((node.y0 + node.y1) / 2 - frame.offsetZ),
    width: round3(node.x1 - node.x0),
    length: round3(node.y1 - node.y0),
    tint: hash32(folder.path) / 4294967296,
    label: folder.name,
  };
}

/** Streets run along each district's edges, in the gap the treemap left around it. */
function streetsFor(node: Placed, frame: Frame, width: number, depth: number): RoadSegment[] {
  const { folder } = node.data.block;
  const gap = streetWidth(folder.depth - 1);
  const x0 = node.x0 - gap / 2;
  const x1 = node.x1 + gap / 2;
  const z0 = node.y0 - gap / 2;
  const z1 = node.y1 + gap / 2;
  const eps = 1e-6;
  // An edge that lies on the parent district's own boundary is not drawn: the parent's street runs just outside it, and a second street
  // there would sit half on top of the first (nested folders made doubled, overlapping roads).
  const parent = node.parent;
  const onParent = (edge: number, bound: number | undefined) => bound !== undefined && Math.abs(edge - bound) <= eps;
  const edges: Array<[string, number, number, number, number, boolean]> = [
    ["north", x0, z0, x1, z0, z0 <= eps || onParent(z0, parent?.y0)],
    ["south", x0, z1, x1, z1, z1 >= depth - eps || onParent(z1, parent?.y1)],
    ["west", x0, z0, x0, z1, x0 <= eps || onParent(x0, parent?.x0)],
    ["east", x1, z0, x1, z1, x1 >= width - eps || onParent(x1, parent?.x1)],
  ];
  return edges
    .filter(([, , , , , onBoundary]) => !onBoundary) // the town's outer edge needs no street
    .map(([side, ax, az, bx, bz]) => ({
      id: `${folder.id}#street-${side}`,
      kind: "street" as const,
      points: [
        { x: round3(ax - frame.offsetX), z: round3(az - frame.offsetZ) },
        { x: round3(bx - frame.offsetX), z: round3(bz - frame.offsetZ) },
      ],
      width: gap,
    }));
}

function emptyTown(repo: RepoModel): LayoutModel {
  const { width, depth } = EMPTY_TOWN;
  const root = repo.root;
  return {
    schemaVersion: 1,
    repoId: repo.id,
    bounds: { width, depth },
    districts: [
      { folderId: root.id, path: root.path, level: 0, x: 0, z: 0, width, length: depth, tint: hash32(root.path) / 4294967296, label: root.name },
    ],
    lots: [],
    roads: [],
    landmarks: [{ id: `${repo.id}:square`, kind: "square", x: 0, z: 0 }],
    decor: [],
  };
}

/**
 * Pure and deterministic: the same RepoModel always yields byte-identical JSON.
 * Randomness only comes from seeds derived from ids (see random.ts); nothing here reads
 * the clock, so `repo.fetchedAt` has no influence on the result.
 */
export function layoutRepo(repo: RepoModel, options: LayoutOptions = {}): LayoutModel {
  const entry = pickEntryPoint(repo.root);
  const rootBlock = buildBlock(repo.root, entry?.id ?? null);
  if (rootBlock.items.length === 0 && rootBlock.children.length === 0) return emptyTown(repo);

  const { root, width, depth, frame, lots } = layTown(rootBlock, options.aspect ?? 4 / 3, entry?.id ?? null);

  const districts: DistrictLayout[] = [];
  const roads = new Map<string, RoadSegment>();
  root.each((node) => {
    if (!node.children) return; // leaves are blocks of lots, already placed
    districts.push(districtOf(node, frame));
    if (node.depth === 0) return;
    for (const road of streetsFor(node, frame, width, depth)) {
      // Neighbouring districts share an edge; keep one copy of identical segments.
      const key = JSON.stringify(road.points);
      if (!roads.has(key)) roads.set(key, road);
    }
  });

  lots.sort((a, b) => compareStrings(a.fileId, b.fileId));
  const landmarks: Landmark[] = [{ id: `${repo.id}:square`, kind: "square", ...findPlazaCenter(lots, width, depth) }];
  const hall = entry && lots.find((l) => l.fileId === entry.id);
  if (entry && hall) landmarks.push({ id: `${repo.id}:town_hall`, kind: "town_hall", x: hall.x, z: hall.z, refId: entry.id });
  rollColors(lots, districts);
  landmarks[0].x = round3(landmarks[0].x);
  landmarks[0].z = round3(landmarks[0].z);

  return {
    schemaVersion: 1,
    repoId: repo.id,
    bounds: { width: round3(width), depth: round3(depth) },
    districts,
    lots,
    roads: [...roads.values()].sort((a, b) => compareStrings(a.id, b.id)),
    landmarks,
    decor: [],
  };
}
