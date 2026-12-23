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
import { hash32, round3 } from "./random";
import { compareStrings } from "./sort";
import { rollColors } from "./colorRoll";
import { FLOOR_HEIGHT, planBuilding, type BuildingPlan } from "./style";
import { courtArea, LANE_WIDTH, planCourts, type CourtCell, type CourtPlan } from "./courts";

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
/** Boost passes the look-back gives each smaller size it tries before judging it. */
const LOOK_BACK_BOOSTS = 2;
/** Share of the houses the look-back may leave below the minimum footprint (or starved), beyond those at the size that fits. */
const LOOK_BACK_SLACK = 0.01;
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
  /** A square's own field (D-098, D-111): a leaf with no lots and no streets of its own, this wide (streets either side included). */
  market?: { side: number; spec: SquareSpec };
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
  // Path order, once: a court keeps files that share a prefix side by side, and every pass of the fit loop reads it.
  items.sort((a, b) => compareStrings(a.id, b.id));
  const itemArea = items.reduce((s, i) => s + i.need, 0);
  // Estimated area including padding. The fit loop in layoutRepo corrects what this misses.
  const plain = items.length ? (Math.sqrt(itemArea) + 2 * BLOCK_MARGIN) ** 2 : 0;
  // Big folders are laid out in courts (D-102): plots a house wide and a garden deep, and lanes.
  const court = courtArea(items);
  const itemsNeed = court > 0 ? Math.max(plain, (Math.sqrt(court) + 2 * BLOCK_MARGIN) ** 2) : plain;
  const childNeed = children.reduce((s, c) => s + c.need, 0);
  // Tiling k tiles in a square adds about sqrt(k) street widths to its side.
  const kids = children.length + (items.length > 0 ? 1 : 0);
  const need = (Math.sqrt(itemsNeed + childNeed) + streetWidth(folder.depth) * Math.sqrt(kids)) ** 2;
  return { folder, items, children, itemsNeed, need };
}

/**
 * The market square's radius for a town of this many files: a hamlet's square still holds a ring of stalls (radius 10 or more), a big
 * town's is the full 22. The field is the square plus a lawn margin all round, so its stalls and festoon posts never meet a street.
 */
export const marketRadiusFor = (files: number): number => Math.min(22, Math.round((9 + 0.5 * Math.sqrt(files)) * 2) / 2);
export const MARKET_MARGIN = 2.5;
/** The field's side before the streets round it are taken off (half a street of its host's on each side). */
const marketSide = (radius: number, depth: number) => 2 * (radius + MARKET_MARGIN) + streetWidth(depth);
const marketField = (radius: number, depth: number) => marketSide(radius, depth) ** 2;
/** The market goes down into the folder at the town's centre while that folder's block is at least this many fields big. */
const HOST_ROOM = 8;

/**
 * How many squares a town has (D-111): a hamlet or a small town has its market square; a bigger town also has neighbourhood squares,
 * one more for each 400 files past 150, up to three more.
 */
export const squareCountFor = (files: number): number => (files < 150 ? 1 : 1 + Math.min(3, Math.floor((files - 150) / 400) + 1));
/** A neighbourhood square's radius: smaller than the market's, but still room for stalls along its sides and benches round a fountain. */
export const neighbourhoodRadiusFor = (files: number): number => Math.max(12, Math.min(16, Math.round(marketRadiusFor(files) * 0.75 * 2) / 2));
/** A neighbourhood square goes in a folder whose block is at least this many of its fields big, so it does not crowd the houses out. */
const NEIGHBOURHOOD_ROOM = 5;

/** One square to lay out: the folder whose block holds its field, its radius, and whether it is the town's market square. */
interface SquareSpec {
  host: string;
  /** The host folder's path, for the square's id. */
  path: string;
  radius: number;
  main: boolean;
}

const countItems = (b: Block): number => b.items.length + b.children.reduce((s, c) => s + countItems(c), 0);

/** `squares`: the squares to lay out, each in its host folder's block (one square to a folder). */
function buildHierarchy(block: Block, squares: readonly SquareSpec[], depth = 0): HNode {
  const kids: HNode[] = [];
  // The square sits in a field of its own among the host's sub-blocks, like a neighbourhood: streets run round it, never through it.
  const spec = squares.find((q) => q.host === block.folder.id);
  if (spec) {
    const area = marketField(spec.radius, depth);
    kids.push({ id: `${block.folder.id}#market`, block, value: area, base: area, market: { side: marketSide(spec.radius, depth), spec } });
  }
  if (block.items.length > 0) {
    kids.push({ id: `${block.folder.id}#lots`, block, value: block.itemsNeed, base: block.itemsNeed });
  }
  for (const child of block.children) kids.push(buildHierarchy(child, squares, depth + 1));
  return { id: block.folder.id, block, children: kids };
}

// -------------------------------------------------------------- treemaps

const byValueThenId = <T extends { value?: number; data: { id: string } }>(a: T, b: T) =>
  (b.value ?? 0) - (a.value ?? 0) || compareStrings(a.data.id, b.data.id);

/**
 * Squarify, except in the block that holds the market (D-098). There the market's field is a square, its area its share of the block, cut
 * at the block's corner nearest the town's centre (cx, cz). The block's other children are split between the two rectangles left (a strip
 * beside the field and the rest of the block), biggest first to the one furthest below its share of the area, and each is squarified.
 * Of the two ways to cut the L (strip across or strip down), the one that squeezes the children less is kept.
 */
const townTile = (tx: number, tz: number) => (node: HierarchyRectangularNode<HNode>, x0: number, y0: number, x1: number, y1: number): void => {
  const kids = node.children ?? [];
  const field = kids.find((k) => k.data.market);
  if (!field) return treemapSquarify(node, x0, y0, x1, y1);
  // The market square leans towards the town's centre; a neighbourhood square towards the middle of its own neighbourhood (D-111).
  const main = field.data.market?.spec.main ?? true;
  const cx = main ? tx : (x0 + x1) / 2;
  const cz = main ? tz : (y0 + y1) / 2;
  const rest = kids.filter((k) => k !== field);
  const w = x1 - x0;
  const h = y1 - y0;
  const side = Math.min(w, h, Math.sqrt(((field.value ?? 0) / (node.value || 1)) * w * h));
  const left = Math.abs(x0 - cx) <= Math.abs(x1 - cx);
  const top = Math.abs(y0 - cz) <= Math.abs(y1 - cz);
  const fx0 = left ? x0 : x1 - side;
  const fy0 = top ? y0 : y1 - side;
  const f = { x0: fx0, y0: fy0, x1: fx0 + side, y1: fy0 + side };
  type R = { x0: number; y0: number; x1: number; y1: number };
  // Strip across: beside the field in x, the field's height; rest: full width, the other rows. Strip down: the same turned.
  const across: R[] = [
    { x0: left ? f.x1 : x0, y0: f.y0, x1: left ? x1 : f.x0, y1: f.y1 },
    { x0, y0: top ? f.y1 : y0, x1, y1: top ? y1 : f.y0 },
  ];
  const down: R[] = [
    { x0: f.x0, y0: top ? f.y1 : y0, x1: f.x1, y1: top ? y1 : f.y0 },
    { x0: left ? f.x1 : x0, y0, x1: left ? x1 : f.x0, y1 },
  ];
  const total = rest.reduce((t, k) => t + (k.value ?? 0), 0) || 1;
  // Children to regions, biggest first, each to the region furthest below its share of the area; scored by how far each region's area is
  // from its children's share (they would be squeezed or left with lawn) and by thin regions.
  const split = (rs: R[], field: R) => {
    const area = rs.map((r) => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0));
    const free = area.reduce((t, v) => t + v, 0) || 1;
    const groups = rs.map(() => ({ kids: [] as typeof kids, value: 0 }));
    for (const k of rest) {
      let g = 0;
      for (let i = 1; i < rs.length; i++) if ((area[i] / free) * total - groups[i].value > (area[g] / free) * total - groups[g].value) g = i;
      groups[g].kids.push(k);
      groups[g].value += k.value ?? 0;
    }
    let cost = 0;
    rs.forEach((r, i) => {
      // A region left empty is lawn round the square, which a small town can spare: it costs less than a squeezed one.
      cost += groups[i].kids.length ? Math.abs(area[i] / free - groups[i].value / total) : 0.3 * (area[i] / free);
      const rw = r.x1 - r.x0;
      const rh = r.y1 - r.y0;
      if (groups[i].kids.length && rw > 0 && rh > 0) cost += 0.05 * Math.max(0, Math.max(rw, rh) / Math.min(rw, rh) - 3);
      else if (groups[i].kids.length) cost += 10;
    });
    // And the square belongs in the middle of the town.
    cost += 0.3 * Math.hypot((field.x0 + field.x1) / 2 - cx, (field.y0 + field.y1) / 2 - cz) / Math.hypot(w, h);
    return { rs, groups, cost, field };
  };
  const candidates = [split(across, f), split(down, f)];
  // The pinwheel: the field inside the block and four regions turning round it (north, east, south, west), the field moved over the
  // middle of the block to where the regions fit their children best. Preferred when about as good, since it keeps the square central.
  if (w > side * 1.6 && h > side * 1.6) {
    const STEPS = 12;
    for (let i = 0; i <= STEPS; i++) {
      for (let j = 0; j <= STEPS; j++) {
        const px = x0 + 0.2 * w + ((0.6 * w - side) * i) / STEPS;
        const py = y0 + 0.2 * h + ((0.6 * h - side) * j) / STEPS;
        const pf = { x0: px, y0: py, x1: px + side, y1: py + side };
        const c = split(
          [
            { x0, y0, x1: pf.x1, y1: pf.y0 },
            { x0: pf.x1, y0, x1, y1: pf.y1 },
            { x0: pf.x0, y0: pf.y1, x1, y1 },
            { x0, y0: pf.y0, x1: pf.x0, y1 },
          ],
          pf,
        );
        // A neighbourhood square (D-111) all the more: the blocks round it each face one of its streets.
        candidates.push({ ...c, cost: c.cost - (main ? 0.1 : 0.3) });
      }
    }
  }
  // The sandwich: the field in a middle column (or row) with a region either side; the rest of the middle column is lawn. Slid along
  // the town to balance the two sides. The natural plan for a town of two or three blocks.
  // Not for a neighbourhood square (D-111): its folder's own houses would face the lawn beside it, not a street.
  for (const along of main ? (["x", "y"] as const) : []) {
    const span = along === "x" ? w : h;
    if (span < side * 1.6) continue;
    const STEPS = 12;
    for (let i = 0; i <= STEPS; i++) {
      const a0 = (along === "x" ? x0 : y0) + 0.2 * span + ((0.6 * span - side) * i) / STEPS;
      const pf = along === "x" ? { x0: a0, y0: (y0 + y1 - side) / 2, x1: a0 + side, y1: (y0 + y1 + side) / 2 } : { x0: (x0 + x1 - side) / 2, y0: a0, x1: (x0 + x1 + side) / 2, y1: a0 + side };
      const rs = along === "x" ? [{ x0, y0, x1: pf.x0, y1 }, { x0: pf.x1, y0, x1, y1 }] : [{ x0, y0, x1, y1: pf.y0 }, { x0, y0: pf.y1, x1, y1 }];
      const c = split(rs, pf);
      const lawn = (along === "x" ? side * (h - side) : side * (w - side)) / (w * h - side * side);
      candidates.push({ ...c, cost: c.cost + 0.3 * lawn });
    }
  }
  const best = candidates.reduce((p, q) => (q.cost < p.cost - 1e-12 ? q : p));
  const f2 = best.field;
  Object.assign(field, f2);
  best.rs.forEach((r, i) => {
    const g = best.groups[i];
    if (g.kids.length === 0) return;
    treemapSquarify({ children: g.kids, value: g.value } as unknown as HierarchyRectangularNode<HNode>, r.x0, r.y0, r.x1, r.y1);
  });
};

function runTownTreemap(root: HNode, width: number, depth: number): Placed {
  const h = hierarchy<HNode>(root, (n) => n.children)
    .sum((n) => n.value ?? 0)
    .sort(byValueThenId);
  return treemap<HNode>()
    .size([width, depth])
    .tile(townTile(width / 2, depth / 2))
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
  /** The lanes of the courts (D-102), already in the town's frame. */
  lanes: RoadSegment[];
  /** The courts' greens (D-102), in the town's frame. */
  greens: Landmark[];
  /** The squares' fields, the market square first. */
  markets: PlacedSquare[];
}

interface PlacedSquare {
  host: string;
  path: string;
  main: boolean;
  x: number;
  z: number;
  radius: number;
  width: number;
  length: number;
}

/**
 * Lays out the town, correcting the area estimate in buildBlock by measuring the result:
 * the whole town grows if buildings shrink broadly, and only the starved blocks grow if a
 * few are squeezed (squarified treemaps can leave thin slivers when sibling sizes differ a lot).
 */
/**
 * The folder that hosts the market (D-098): one rough treemap of the town without it, then down from the root through the block that
 * covers the town's centre, while that block is still HOST_ROOM fields big. The market then sits in the heart of the town, in a field
 * of its own among blocks of about its size.
 */
function marketHost(rootBlock: Block, aspect: number): SquareSpec[] {
  const files = countItems(rootBlock);
  const radius = marketRadiusFor(files);
  const count = squareCountFor(files);
  const small = neighbourhoodRadiusFor(files);
  const area = rootBlock.need + marketField(radius, 0) + (count - 1) * marketField(small, 1);
  const width = Math.sqrt(area * aspect);
  const depth = area / width;
  const rough = runTownTreemap(buildHierarchy(rootBlock, []), width, depth);
  let host: Placed = rough;
  for (;;) {
    const inside = (host.children ?? []).find((c) => c.children && c.x0 <= width / 2 && width / 2 <= c.x1 && c.y0 <= depth / 2 && depth / 2 <= c.y1);
    if (!inside || (inside.x1 - inside.x0) * (inside.y1 - inside.y0) < HOST_ROOM * marketField(radius, inside.depth)) break;
    host = inside;
  }
  const squares: SquareSpec[] = [{ host: host.data.block.folder.id, path: host.data.block.folder.path, radius, main: true }];
  if (count === 1) return squares;
  // Neighbourhood squares (D-111): in folders roomy enough for one, as far from the squares already placed as can be, so each part of a
  // big town has a square of its own. A folder holds at most one square; ties go to the folder's path, so the choice is stable.
  const centre = (n: Placed) => ({ x: (n.x0 + n.x1) / 2, z: (n.y0 + n.y1) / 2 });
  const placed = [centre(host)];
  const used = new Set([squares[0].host]);
  const minGap = Math.hypot(width, depth) * 0.22;
  const pool = rough.descendants().filter((n) => n.depth > 0 && n.children && (n.x1 - n.x0) * (n.y1 - n.y0) >= NEIGHBOURHOOD_ROOM * marketField(small, n.depth) && Math.min(n.x1 - n.x0, n.y1 - n.y0) >= marketSide(small, n.depth) * 1.7);
  while (squares.length < count) {
    let best: Placed | null = null;
    let bestGap = 0;
    for (const n of pool) {
      const id = n.data.block.folder.id;
      if (used.has(id)) continue;
      const c = centre(n);
      const gap = Math.min(...placed.map((p) => Math.hypot(p.x - c.x, p.z - c.z)));
      if (gap < minGap) continue;
      // Among folders far enough apart, the one nearest the top of the tree (a real neighbourhood, not a test fixture deep inside
      // one), then the furthest from the squares already placed, then by path.
      const better = !best || n.depth < best.depth || (n.depth === best.depth && (gap > bestGap + 1e-9 || (Math.abs(gap - bestGap) <= 1e-9 && compareStrings(id, best.data.block.folder.id) < 0)));
      if (better) {
        best = n;
        bestGap = gap;
      }
    }
    if (!best) break;
    used.add(best.data.block.folder.id);
    placed.push(centre(best));
    squares.push({ host: best.data.block.folder.id, path: best.data.block.folder.path, radius: small, main: false });
  }
  return squares;
}

function layTown(rootBlock: Block, aspect: number, entryId: string | null): Town {
  const specs = marketHost(rootBlock, aspect);
  const hRoot = buildHierarchy(rootBlock, specs);
  const leaves: HNode[] = [];
  const collect = (n: HNode) => (n.children ? n.children.forEach(collect) : leaves.push(n));
  collect(hRoot);

  const boost = new Map<string, number>();
  // The market's field comes out of the town's area: the folders keep the room they need.
  let area = rootBlock.need + specs.reduce((t, q) => t + marketField(q.radius, q.main ? 0 : 1), 0);
  let town: Town | null = null;
  // Each field's share of the town: corrected each pass so the field stays its square's size however much the town grows.
  const fieldScale = new Map(specs.map((q) => [q.host, 1]));
  const wantSide = (q: SquareSpec) => 2 * (q.radius + MARKET_MARGIN);
  /** One layout at this area with the current boosts and field share. */
  const attempt = (area: number) => {
    for (const leaf of leaves) leaf.value = (leaf.base ?? 0) * (leaf.market ? (fieldScale.get(leaf.market.spec.host) ?? 1) : (boost.get(leaf.id) ?? 1));
    const width = Math.sqrt(area * aspect);
    const depth = area / width;
    const root = runTownTreemap(hRoot, width, depth);
    const frame: Frame = { offsetX: width / 2, offsetZ: depth / 2 };
    const lots: LotLayout[] = [];
    const lanes: RoadSegment[] = [];
    const greens: Landmark[] = [];
    const shrink: number[] = [];
    const starved = new Set<string>();
    const squares: PlacedSquare[] = [];
    const fieldSides = new Map<string, number>();
    for (const leaf of root.leaves()) {
      const spec = leaf.data.market?.spec;
      if (spec) {
        // The circle fits the field's shorter side; the field's size is corrected by its area, which follows its share smoothly.
        const side = Math.min(leaf.x1 - leaf.x0, leaf.y1 - leaf.y0);
        fieldSides.set(spec.host, Math.sqrt((leaf.x1 - leaf.x0) * (leaf.y1 - leaf.y0)));
        // The leaf is already inside its streets (d3 took half a street off each side).
        squares.push({ host: spec.host, path: spec.path, main: spec.main, x: round3((leaf.x0 + leaf.x1) / 2 - frame.offsetX), z: round3((leaf.y0 + leaf.y1) / 2 - frame.offsetZ), radius: Math.min(spec.radius, Math.floor((side / 2 - MARKET_MARGIN) * 2) / 2), width: round3(leaf.x1 - leaf.x0), length: round3(leaf.y1 - leaf.y0) });
        continue;
      }
      placeLots(leaf, frame, entryId, lots, lanes, greens, shrink, starved);
    }
    shrink.sort((p, q) => p - q);
    const p5 = shrink[Math.floor(shrink.length * 0.05)] ?? 1;
    const fieldOk = specs.every((q) => {
      const got = fieldSides.get(q.host) ?? 0;
      return got >= wantSide(q) && got <= wantSide(q) * 1.25;
    });
    squares.sort((p, q) => (p.main === q.main ? compareStrings(p.host, q.host) : p.main ? -1 : 1));
    const thin = lots.filter((l) => Math.min(l.width, l.length) < MIN_FOOTPRINT_SIDE - 1e-6).length;
    const starvedLots = shrink.filter((v) => v < STARVED_BELOW).length;
    return { town: { root, width, depth, frame, lots, lanes, greens, markets: squares } as Town, p5, starved, starvedLots, fieldSides, fieldOk, thin, ok: p5 >= FIT_TARGET && starved.size === 0 && fieldOk };
  };
  let failed = 0;
  let thin = 0;
  for (let pass = 0; pass < MAX_FIT_PASSES; pass++) {
    const r = attempt(area);
    town = r.town;
    thin = r.thin;
    if (!r.fieldOk) for (const q of specs) fieldScale.set(q.host, (fieldScale.get(q.host) ?? 1) * ((wantSide(q) * 1.1) / Math.max(1, r.fieldSides.get(q.host) ?? 1)) ** 2);
    if (r.ok) break;
    if (r.p5 < FIT_TARGET) {
      failed = area;
      area *= Math.min(2, (FIT_TARGET + 0.1) / Math.max(r.p5, 0.05));
    }
    for (const id of r.starved) boost.set(id, Math.min(MAX_BOOST, (boost.get(id) ?? 1) * BOOST_STEP));
  }
  // The growth steps are coarse (up to 1.4x a side): look back between the last size that was too small and the one that fits, and keep
  // the smallest that still fits, so the town is no bigger than it needs to be (D-098).
  for (let k = 0; k < 3 && failed > 0 && town; k++) {
    const mid = Math.sqrt(failed * area);
    const keep = new Map(fieldScale);
    const keepBoost = new Map(boost);
    for (const [k, v] of fieldScale) fieldScale.set(k, v * (area / mid));
    let r = attempt(mid);
    // The boosts were tuned at the bigger size: a few small blocks starve at this one. Give them their boost passes here too before
    // judging the size (D-102: a court's bigger blocks made this common enough to keep towns far bigger than they need be).
    for (let b = 0; b < LOOK_BACK_BOOSTS && r.p5 >= FIT_TARGET && r.fieldOk && r.starved.size > 0; b++) {
      for (const id of r.starved) boost.set(id, Math.min(MAX_BOOST, (boost.get(id) ?? 1) * BOOST_STEP));
      r = attempt(mid);
    }
    // Smaller if it still fits, give or take a few houses: at most LOOK_BACK_SLACK of the town's houses more below the minimum
    // footprint (or starved) than at the size that fits. A one-file folder squeezed into a sliver by the streets round it would otherwise
    // keep the whole town a third bigger than it needs to be (D-102).
    const slack = Math.ceil(LOOK_BACK_SLACK * r.town.lots.length);
    if (r.p5 >= FIT_TARGET && r.fieldOk && r.thin <= thin + slack && r.starvedLots <= slack) {
      area = mid;
      town = r.town;
    } else {
      failed = mid;
      for (const [k, v] of keep) fieldScale.set(k, v);
      boost.clear();
      for (const [id, v] of keepBoost) boost.set(id, v);
    }
  }
  if (town && failed > 0) {
    // The last look-back may have failed: lay out the kept size again so the result is the one that fits.
    const r = attempt(area);
    town = r.town;
  }
  return town as Town;
}

// ---------------------------------------------------------------- output

interface Frame {
  offsetX: number;
  offsetZ: number;
}

/** A tile of a block: where one building may stand, and which way its door faces (when the block is a court). */
interface Tile {
  item: Item;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  facing?: CourtCell["facing"];
}

/** How well tiles hold their buildings: the 5th percentile of each tile's fit (shorter side over the building's shorter side, at most 1). */
function tilesFit(tiles: readonly Tile[]): number {
  const fits = tiles
    .map((t) => {
      const w = t.item.plan.side * Math.sqrt(t.item.plan.aspect);
      const l = t.item.plan.side / Math.sqrt(t.item.plan.aspect);
      const cw = t.x1 - t.x0;
      const cl = t.y1 - t.y0;
      return Math.min(1, Math.max(0, Math.min(cw, cl) / Math.min(w, l)), Math.max(0, Math.max(cw, cl) / Math.max(w, l)));
    })
    .sort((a, b) => a - b);
  return fits[Math.floor(fits.length * 0.05)] ?? 0;
}

/**
 * A block's plan: a court, or the plain treemap where a court would not hold its houses about as well (a thin strip of a block cannot be
 * cut into rows; access to a lane is worth a little squeeze, not a house that cannot stand).
 */
function blockPlan(block: Block, ordered: readonly Item[], rw: number, rl: number, reach: number, margin: number): { court: CourtPlan | null; tiles: Tile[] } {
  const planned = planCourts(ordered, rw, rl, reach, block.folder.id);
  const byId = new Map(ordered.map((i) => [i.id, i]));
  const courtTiles: Tile[] | null = planned
    ? planned.cells.map((c) => {
        // Half the block margin on each side of a cell: neighbours keep the same gap as in a treemap, the block's edge half of it.
        const m = margin / 2;
        return { item: byId.get(c.id) as Item, x0: c.x0 + m, y0: c.y0 + m, x1: c.x1 - m, y1: c.y1 - m, facing: c.facing };
      })
    : null;
  // A court that fits nearly every house cannot lose to the treemap, which is then not planned at all.
  const courtFit = courtTiles ? tilesFit(courtTiles) : 0;
  const plain = courtFit >= 0.9 ? null : treemapTiles(block, rw, rl, margin);
  const court = planned && courtTiles && (!plain || courtFit >= tilesFit(plain) - 0.1) ? planned : null;
  return { court, tiles: court && courtTiles ? courtTiles : (plain ?? treemapTiles(block, rw, rl, margin)) };
}

/** The block's tiles from a plain squarified treemap, as before courts: for a folder with only a few houses. */
function treemapTiles(block: Block, rw: number, rl: number, margin: number): Tile[] {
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
  return (inner.leaves() as HierarchyRectangularNode<(typeof inner)["data"]>[]).map((c) => ({ item: c.data.item as Item, x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 }));
}

/**
 * Places one block's lots. `shrink` receives each building's area relative to its intended footprint. A block with many houses is laid
 * out in courts (D-102): its lanes go to `lanes`, every house fronts a lane or the block's street, and stands a little forward on its
 * plot with a garden behind.
 */
function placeLots(
  leaf: Placed,
  frame: Frame,
  entryId: string | null,
  lots: LotLayout[],
  lanes: RoadSegment[],
  greens: Landmark[],
  shrink: number[],
  starved: Set<string>,
): void {
  const { block } = leaf.data;
  const rw = leaf.x1 - leaf.x0;
  const rl = leaf.y1 - leaf.y0;
  // Padding shrinks with the block, so a narrow block cannot be padded down to nothing.
  const margin = Math.min(BLOCK_MARGIN, Math.min(rw, rl) / 8);
  // Already in path order (buildBlock), so files that share a prefix are neighbours in a row.
  const ordered = block.items;
  // The street round the block runs its centre line half a street (of the folder's own street width) outside the block.
  const reach = streetWidth(leaf.parent?.depth ?? 0) / 2;
  const { court, tiles } = blockPlan(block, ordered, rw, rl, reach, margin);
  if (court) {
    for (const lane of court.lanes) {
      lanes.push({
        id: `${block.folder.id}#${lane.id}`,
        kind: "street",
        points: [
          { x: round3(leaf.x0 + lane.a.x - frame.offsetX), z: round3(leaf.y0 + lane.a.y - frame.offsetZ) },
          { x: round3(leaf.x0 + lane.b.x - frame.offsetX), z: round3(leaf.y0 + lane.b.y - frame.offsetZ) },
        ],
        width: LANE_WIDTH,
      });
    }
    court.greens.forEach((g, i) => {
      greens.push({
        id: `${block.folder.id}#green-${i}`,
        kind: "green",
        x: round3(leaf.x0 + (g.x0 + g.x1) / 2 - frame.offsetX),
        z: round3(leaf.y0 + (g.y0 + g.y1) / 2 - frame.offsetZ),
        width: round3(g.x1 - g.x0),
        length: round3(g.y1 - g.y0),
        refId: block.folder.id,
      });
    });
  }

  const blockCenterZ = leaf.y0 + rl / 2;
  for (const cell of tiles) {
    const item = cell.item;
    const cw = Math.max(0, cell.x1 - cell.x0);
    const cl = Math.max(0, cell.y1 - cell.y0);
    let w = item.plan.side * Math.sqrt(item.plan.aspect);
    let l = item.plan.side / Math.sqrt(item.plan.aspect);
    // Orient the building like its tile, so a wide tile gets a wide building.
    if (cw < cl !== w < l) [w, l] = [l, w];
    // Fill the tile: grow or shrink the building until its footprint covers LOT_FILL of the tile,
    // within what fits (the building stays inside its tile, so it cannot overlap a neighbour or leave its
    // district), never below the minimum footprint and never past MAX_GROWTH times its intended size.
    const lotMargin = Math.min(LOT_MARGIN, Math.min(cw, cl) / 8);
    const availW = cw - 2 * lotMargin;
    const availL = cl - 2 * lotMargin;
    const fits = Math.max(0, Math.min(availW / w, availL / l));
    // Measured against the intended size, as before: the fit loop reads this to grow starved blocks.
    const fitScale = Math.min(1, fits);
    shrink.push(fitScale * fitScale);
    if (fitScale * fitScale < STARVED_BELOW) starved.add(leaf.data.id);
    const wanted = Math.sqrt((LOT_FILL * cw * cl) / (w * l));
    const floor = MIN_FOOTPRINT_SIDE / Math.min(w, l);
    const scale = Math.min(fits, Math.max(floor, Math.min(wanted, MAX_GROWTH)));
    const bw = Math.max(MIN_LOT_SIDE, round3(w * scale));
    const bl = Math.max(MIN_LOT_SIDE, round3(l * scale));

    let cx = leaf.x0 + cell.x0 + cw / 2;
    let cz = leaf.y0 + cell.y0 + cl / 2;
    let north = cz < blockCenterZ;
    if (cell.facing) {
      north = cell.facing === "north";
      // In a court the house stands forward on its plot, towards its lane, with the garden behind; how far, and how far off the middle
      // of its frontage, is seeded per file, so a row's front line is never ruled straight. Never past the tile, so never on a neighbour.
      const slackZ = Math.max(0, (availL - bl) / 2);
      const slackX = Math.max(0, (availW - bw) / 2);
      const h = hash32(item.id);
      const forward = 0.35 + 0.45 * ((h & 0xffff) / 0xffff);
      const sideways = (((h >>> 16) & 0xffff) / 0xffff - 0.5) * 0.8;
      cz += (north ? -1 : 1) * slackZ * forward;
      cx += slackX * sideways;
    }
    lots.push({
      fileId: item.id,
      folderId: block.folder.id,
      x: round3(cx - frame.offsetX),
      z: round3(cz - frame.offsetZ),
      width: bw,
      length: bl,
      height: round3(item.plan.style.floors * FLOOR_HEIGHT),
      // Lanes and streets run east-west in front of the rows, so doors face north or south.
      rotationY: north ? round3(Math.PI) : 0,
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

/**
 * The market's field is a block of its own (D-109): a street runs along every side of it. Streets are drawn round districts, and the
 * field is a leaf beside its host's own houses, so a side facing them (or open lawn) had none, and the square shared its block with
 * houses. Each stretch of the field's edge that no street already runs along gets one, in the gap the treemap left there, carried on
 * to meet the street it ends at. Sides on the town's outer edge need none (the ring road runs there).
 */
function marketStreets(root: Placed, frame: Frame, roads: readonly RoadSegment[], width: number, depth: number): RoadSegment[] {
  const out: RoadSegment[] = [];
  // Square by square, each seeing the streets laid for the ones before, so two squares side by side share the street between them.
  for (const leaf of root.leaves()) if (leaf.data.market && leaf.parent) out.push(...fieldStreets(leaf, frame, [...roads, ...out], width, depth));
  return out;
}

function fieldStreets(leaf: Placed, frame: Frame, roads: readonly RoadSegment[], width: number, depth: number): RoadSegment[] {
  if (!leaf.parent) return [];
  const gap = streetWidth(leaf.parent.depth);
  const eps = 1e-6;
  const x0 = leaf.x0 - gap / 2;
  const x1 = leaf.x1 + gap / 2;
  const z0 = leaf.y0 - gap / 2;
  const z1 = leaf.y1 + gap / 2;
  const segDist = (px: number, pz: number, a: { x: number; z: number }, b: { x: number; z: number }) => {
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((px - a.x) * ex + (pz - a.z) * ez) / (ex * ex + ez * ez || 1)));
    return Math.hypot(px - a.x - ex * t, pz - a.z - ez * t);
  };
  // Is the point (in the treemap's frame) on a street already?
  const covered = (x: number, z: number) =>
    roads.some((r) => r.kind === "street" && r.points.some((p, i) => i > 0 && segDist(x - frame.offsetX, z - frame.offsetZ, r.points[i - 1], p) < r.width / 2 + 0.5));
  const sides: Array<[string, number, number, number, number, boolean]> = [
    ["north", x0, z0, x1, z0, z0 <= eps],
    ["south", x0, z1, x1, z1, z1 >= depth - eps],
    ["west", x0, z0, x0, z1, x0 <= eps],
    ["east", x1, z0, x1, z1, x1 >= width - eps],
  ];
  const out: RoadSegment[] = [];
  for (const [side, ax, az, bx, bz, edge] of sides) {
    if (edge) continue;
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(len);
    const free: Array<[number, number]> = [];
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * len;
      if (covered(ax + ((bx - ax) * t) / len, az + ((bz - az) * t) / len)) continue;
      const last = free[free.length - 1];
      if (last && t - last[1] <= len / n + 1e-9) last[1] = t;
      else free.push([t, t]);
    }
    free
      .filter(([a, b]) => b - a > 1)
      .forEach(([a, b], k) => {
        // On into the street each end meets (or to the corner, where the next side's own new street starts).
        const from = a <= eps ? 0 : Math.max(0, a - gap / 2 - 0.5);
        const to = b >= len - 1 - eps ? len : Math.min(len, b + gap / 2 + 0.5);
        out.push({
          id: `${leaf.data.id}-street-${side}${k ? `-${k}` : ""}`,
          kind: "street",
          points: [
            { x: round3(ax + ((bx - ax) * from) / len - frame.offsetX), z: round3(az + ((bz - az) * from) / len - frame.offsetZ) },
            { x: round3(ax + ((bx - ax) * to) / len - frame.offsetX), z: round3(az + ((bz - az) * to) / len - frame.offsetZ) },
          ],
          width: gap,
        });
      });
  }
  return out;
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

  const { root, width, depth, frame, lots, lanes, greens, markets } = layTown(rootBlock, options.aspect ?? 4 / 3, entry?.id ?? null);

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

  for (const lane of lanes) roads.set(JSON.stringify(lane.points), lane);
  for (const street of marketStreets(root, frame, [...roads.values()], width, depth)) roads.set(JSON.stringify(street.points), street);
  lots.sort((a, b) => compareStrings(a.fileId, b.fileId));
  // The market square first (consumers that want "the" square take the first), then the neighbourhood squares, named by their folder.
  const landmarks: Landmark[] = markets.map((m) => ({
    id: m.main ? `${repo.id}:square` : `${repo.id}:square:${m.path}`,
    kind: "square" as const,
    x: m.x,
    z: m.z,
    radius: m.radius,
    ...(m.width > 0 ? { width: m.width, length: m.length } : {}),
    ...(m.main ? {} : { refId: m.host }),
  }));
  const hall = entry && lots.find((l) => l.fileId === entry.id);
  if (entry && hall) landmarks.push({ id: `${repo.id}:town_hall`, kind: "town_hall", x: hall.x, z: hall.z, refId: entry.id });
  landmarks.push(...[...greens].sort((a, b) => compareStrings(a.id, b.id)));
  rollColors(lots, districts);
  for (const m of landmarks) {
    m.x = round3(m.x);
    m.z = round3(m.z);
  }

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
