import { hash32 } from "./random";

/**
 * Courts (D-102): how a folder with many files lays out its houses. A plain treemap of lots left houses in the middle of a big block with
 * no street to reach (a folder of 150 files was a field of 150 sheds). Instead the block is cut into bands, each band two rows of houses
 * back to back, with a lane between bands: every house fronts a lane or the block's own street, its door towards it, and its back garden
 * meets the back garden of the row behind. Long bands are cut by cross lanes, staggered from band to band, so the lanes meet in Ts the
 * way an old town's do rather than in a grid of crossroads.
 *
 * A row is planned like a terrace: each house gets a frontage in proportion to its own side, and the row is as deep as its deepest house,
 * so a small house has a narrow plot with a long garden and a big one a wide plot, instead of every plot being cut to its area (which gave
 * big houses shallow slivers they could not stand in).
 *
 * Bands are cut by house size (big houses share a street, small ones another) and rows keep path order, so files that share a name
 * prefix and a size stand side by side. Pure: the same items in the same rectangle always give the same plan.
 */

/** Width of a lane between rows: the narrowest street the traffic and footpath profile supports (one lane, `roadProfile`). */
export const LANE_WIDTH = 6.5;
/**
 * Front gardens: plots stand this far back from each side of a lane. A kit house is often drawn a little bigger than its plot (it has a
 * minimum scale), and without a verge its front would stand on the lane's footpath.
 */
export const VERGE = 2;
/** Room a lane takes between the rows either side of it: the lane and a verge on each side. */
const LANE_ROOM = LANE_WIDTH + 2 * VERGE;
/** A folder with at least this many houses gets courts; fewer stand round the block's edge anyway. */
export const COURT_MIN_ITEMS = 6;
/** A court of at least this many houses keeps a green at its heart (D-102): open ground for trees, benches and a paddock. */
export const GREEN_MIN_ITEMS = 24;
/** The green's side for a court of `n` houses: a bigger neighbourhood has a bigger green, up to a small park. */
export const greenSide = (n: number): number => Math.min(40, 22 + Math.sqrt(n));
/** A row longer than about this is cut by a cross lane. */
export const CROSS_SPACING = 110;
/** Each row of a band holds at least this many houses on average, or the band is not cut. */
const MIN_PER_ROW = 2;
/** The depth a plot is planned to have, as a multiple of its house's side: the house and a garden behind it. */
const GARDEN = 1.35;

export interface CourtItem {
  id: string;
  need: number;
}

export interface CourtCell {
  id: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** The side the house's door faces: the lane or street on that side of its row. */
  facing: "north" | "south";
}

/** A lane's centre line in the block's local frame; it runs `reach` past the block's edge to meet the street round the block. */
export interface CourtLane {
  id: string;
  a: { x: number; y: number };
  b: { x: number; y: number };
}

export interface CourtPlan {
  cells: CourtCell[];
  lanes: CourtLane[];
  /** The court's green, if it has one: ground kept open in its middle band, fronting the lanes or streets either side. */
  greens: Array<{ x0: number; y0: number; x1: number; y1: number }>;
}

const side = (i: CourtItem) => Math.sqrt(i.need);
const sumSide = (items: readonly CourtItem[]) => items.reduce((s, i) => s + side(i), 0);
const maxSide = (items: readonly CourtItem[]) => items.reduce((s, i) => Math.max(s, side(i)), 0);

/** Splits `items` (in order) into contiguous groups whose frontage (sum of sides) comes close to `targets` (cumulative shares ending at 1). */
function partition<T extends CourtItem>(items: readonly T[], targets: readonly number[]): T[][] {
  const total = sumSide(items) || 1;
  const groups: T[][] = targets.map(() => []);
  let g = 0;
  let acc = 0;
  items.forEach((item, idx) => {
    const left = items.length - idx;
    // Move on when this group has passed its share (taking the item would overshoot more than leaving it), but never leave a later
    // group empty: each needs one item at least.
    while (g < targets.length - 1 && groups[g].length > 0 && (acc + side(item) / 2) / total > targets[g]) g++;
    while (g < targets.length - 1 && left <= targets.length - 1 - g) g++;
    groups[g].push(item);
    acc += side(item);
  });
  return groups;
}

const evenTargets = (n: number) => Array.from({ length: n }, (_, i) => (i + 1) / n);

/** How many cross lanes a band of this width and this many houses gets. */
function crossCount(n: number, width: number): number {
  return Math.max(0, Math.min(Math.floor(width / CROSS_SPACING), Math.floor(n / (2 * MIN_PER_ROW)) - 1));
}

/** The most bands a court of `n` houses is cut into: a thin, deep block may take a pair of houses per band. */
const maxBands = (n: number) => Math.max(1, Math.floor(n / 2));

/** The plan for exactly `k` bands. */
function planBands(
  items: readonly CourtItem[],
  bySize: readonly CourtItem[],
  order: ReadonlyMap<CourtItem, number>,
  k: number,
  width: number,
  depth: number,
  reach: number,
  seed: string,
): CourtPlan | null {
  const green = items.length >= GREEN_MIN_ITEMS ? greenSide(items.length) : 0;
  // A verge along the block's own edges too, where the streets round the block run.
  const free = depth - 2 * VERGE - (k - 1) * LANE_ROOM;
  if (free <= 0 || width <= 0) return null;
  // Bands by house size (`bySize`); within a band, path order again, so related files are neighbours.
  const bands = partition(bySize, evenTargets(k)).map((sized, b) => {
    const band = [...sized].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    const m = crossCount(band.length, width);
    // Brick bond: cross lanes at even shares of the band, every other band's moved on by half a column, and each nudged by up to an
    // eighth of a column (seeded), so a cross lane always meets the lane in a T, never in a crossroads with the next band's.
    const half = b % 2 === 1 ? 0.5 : 0;
    const targets = Array.from({ length: m + 1 }, (_, i) =>
      i === m ? 1 : (i + 1 - half + (hash32(`${seed}#${b}#${i}`) / 4294967296 - 0.5) / 4) / (m + 1),
    );
    // Each column: two rows back to back (a lone house fills the column and faces north), and a cross lane after it but the last.
    const columns: Array<{ rows: CourtItem[][]; lane: boolean; green?: number }> = partition(band, targets).map((col, c) => ({
      rows: col.length === 1 ? [col] : partition(col, [0.5, 1]),
      lane: c < m,
    }));
    // The green takes the middle of the middle band, between two columns of houses.
    if (green > 0 && b === Math.floor(k / 2)) columns.splice(Math.ceil(columns.length / 2), 0, { rows: [], lane: false, green });
    // The band is as deep as its deepest pair of rows (or its green).
    const need = columns.reduce((d, col) => Math.max(d, col.green ?? col.rows.reduce((s, r) => s + maxSide(r), 0)), 0);
    return { columns, need };
  });
  const wanted = bands.reduce((s, b) => s + b.need, 0) || 1;

  const cells: CourtCell[] = [];
  const lanes: CourtLane[] = [];
  const greens: CourtPlan["greens"] = [];
  let y = VERGE;
  bands.forEach(({ columns, need }, b) => {
    const bandDepth = (free * need) / wanted;
    const y0 = y;
    const y1 = y + bandDepth;
    const m = columns.filter((c) => c.lane).length;
    const freeW = width - 2 * VERGE - m * LANE_ROOM;
    // A column is as wide as its longer row (a green as wide as it is deep).
    const colFront = columns.map((col) => col.green ?? Math.max(...col.rows.map(sumSide)));
    const front = colFront.reduce((s, v) => s + v, 0) || 1;
    // A green keeps about its own shape (no wider than 1.3 times its side) when the block is roomier than planned: the houses take the
    // slack as wider gardens, instead of the green becoming a long strip of lawn.
    const greenCol = columns.findIndex((col) => col.green);
    const greenW = greenCol < 0 ? 0 : Math.min((freeW * colFront[greenCol]) / front, 1.3 * (columns[greenCol].green ?? 0));
    const houseFront = front - (greenCol < 0 ? 0 : colFront[greenCol]) || 1;
    let x = VERGE;
    columns.forEach(({ rows, lane, green: g }, c) => {
      const colW = g ? greenW : greenCol < 0 ? (freeW * colFront[c]) / front : ((freeW - greenW) * colFront[c]) / houseFront;
      if (g) greens.push({ x0: x, y0, x1: x + colW, y1 });
      const rowsNeed = rows.reduce((s, r) => s + maxSide(r), 0) || 1;
      let ry = y0;
      rows.forEach((row, r) => {
        // The two rows share the band's depth by their deepest houses, so the line between their gardens jogs from column to column.
        const rowDepth = rows.length === 1 ? bandDepth : (bandDepth * maxSide(row)) / rowsNeed;
        const rowFront = sumSide(row) || 1;
        let rx = x;
        for (const item of row) {
          const w = (colW * side(item)) / rowFront;
          cells.push({ id: item.id, x0: rx, y0: ry, x1: rx + w, y1: ry + rowDepth, facing: r === 0 ? "north" : "south" });
          rx += w;
        }
        ry += rowDepth;
      });
      x += colW;
      if (lane) {
        // The cross lane runs from the lane (or street) above the band to the one below it.
        const lx = x + LANE_ROOM / 2;
        lanes.push({
          id: `cross-${b}-${c}`,
          a: { x: lx, y: b === 0 ? -reach : y0 - LANE_ROOM / 2 },
          b: { x: lx, y: b === k - 1 ? depth + reach : y1 + LANE_ROOM / 2 },
        });
        x += LANE_ROOM;
      }
    });
    y = y1;
    if (b < k - 1) {
      lanes.push({ id: `lane-${b}`, a: { x: -reach, y: y + LANE_ROOM / 2 }, b: { x: width + reach, y: y + LANE_ROOM / 2 } });
      y += LANE_ROOM;
    }
  });
  return { cells, lanes, greens };
}

/** How well a plan fits its houses: the 5th percentile of each plot's shorter side over its house's side (1 or more: every house fits). */
function fitOf(plan: CourtPlan, sides: ReadonlyMap<string, number>): { p5: number; garden: number } {
  const fits: number[] = [];
  let garden = 0;
  for (const c of plan.cells) {
    const s = sides.get(c.id) ?? 1;
    fits.push(Math.min(c.x1 - c.x0, c.y1 - c.y0) / s);
    garden += (c.y1 - c.y0) / s;
  }
  fits.sort((a, b) => a - b);
  return { p5: fits[Math.floor(fits.length * 0.05)] ?? 0, garden: garden / Math.max(1, plan.cells.length) };
}

/**
 * The court plan of a block `width` by `depth` (local frame, y grows south), or null when the block is better left to a plain treemap
 * (too few houses). `reach`: how far past the block's edge the street round it runs its centre line, so lanes end on it. `seed` staggers
 * the cross lanes. Every band count is tried; the one whose plots fit their houses best wins, and among those that fit about as well, the
 * one whose plots come nearest a house and a garden in depth.
 */
export function planCourts(items: readonly CourtItem[], width: number, depth: number, reach: number, seed: string): CourtPlan | null {
  if (items.length < COURT_MIN_ITEMS || width <= 0 || depth <= 0) return null;
  const sideById = new Map(items.map((i) => [i.id, side(i)]));
  // Path order as given, by position: bands are re-sorted to it for every band count tried.
  const order = new Map(items.map((i, n) => [i, n] as const));
  // Bands by house size, so a band's houses are about as deep as each other and its rows waste little ground: a street of big houses, a
  // street of small ones, as a real town has. Sorted once for every band count tried.
  const bySize = [...items].sort((a, b) => side(b) - side(a) || (order.get(a) ?? 0) - (order.get(b) ?? 0));
  const options: Array<{ plan: CourtPlan; fit: number; garden: number }> = [];
  // Band counts near the one the depth suggests for a typical house: a few plans, not one per possible count (a 200-house folder would
  // otherwise plan a hundred courts per pass of the fit loop).
  const typical = Math.sqrt(items.reduce((s, i) => s + i.need, 0) / items.length);
  const guess = Math.round((depth + LANE_ROOM) / (2 * typical + LANE_ROOM));
  // Clamped into the counts possible: a deep block of a few houses may suggest more bands than it has houses for.
  const most = maxBands(items.length);
  const first = Math.min(most, Math.max(1, guess - 1));
  for (let k = first; k <= Math.min(most, Math.max(first, guess + 1)); k++) {
    const plan = planBands(items, bySize, order, k, width, depth, reach, seed);
    if (!plan) break;
    const { p5, garden } = fitOf(plan, sideById);
    options.push({ plan, fit: Math.min(p5, 1), garden });
  }
  const top = Math.max(...options.map((o) => o.fit));
  // Fewer bands win a tie (the first found): fewer lanes.
  let best: (typeof options)[number] | null = null;
  for (const o of options) if (o.fit >= top - 0.02 && (!best || Math.abs(o.garden - GARDEN) < Math.abs(best.garden - GARDEN) - 1e-9)) best = o;
  return best?.plan ?? null;
}

/**
 * The area a court of these houses takes, for the layout's estimate before the block's shape is known: plots a house wide and a house and
 * a garden deep (bands of like-sized houses keep that close to their need), and the lanes of a square block of that area. The fit loop
 * corrects what this misses.
 */
export function courtArea(items: readonly CourtItem[]): number {
  if (items.length < COURT_MIN_ITEMS) return 0;
  // Bands of like-sized houses waste little ground, so plots come close to the houses' own need (their gap and slack included).
  const plots = items.reduce((s, i) => s + i.need, 0);
  const sq = Math.sqrt(plots);
  // A band of two rows of typical plots, and a lane per band boundary and per cross lane.
  const typical = Math.sqrt(plots / items.length);
  const bands = Math.max(1, Math.min(maxBands(items.length), Math.round((sq + LANE_ROOM) / (2 * typical + LANE_ROOM))));
  const cross = crossCount(items.length / bands, sq);
  const green = items.length >= GREEN_MIN_ITEMS ? greenSide(items.length) ** 2 : 0;
  return plots + green + (bands - 1) * LANE_ROOM * sq + cross * LANE_ROOM * sq;
}
