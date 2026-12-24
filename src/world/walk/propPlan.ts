import { hash32 } from "@/lib/layout/random";
import { boxOnStreet, RING_WIDTH, ringRoad, streetIndex, townStreets } from "../streetNetwork";
import { planMarket, planMarkets, type MarketPlan } from "../marketPlan";
import type { LayoutModel } from "@/types";
import { PROP_ASSETS } from "../assets";
import { PALETTE } from "../palette";
import { planDecor, plazaRadius, type DecorItem } from "../decor";
import { inSquareField } from "../plazaShape";
import { PADDOCK, obstacleIndex, paddockToWorld, planMeadows, type Meadow } from "../life";
import { isOnIsland, type IslandPlan } from "../island";
import { indexFootprints, pushOut, type Footprint } from "../stream/collision";
import { doorWorld, fitScale, pickAsset } from "./buildingKit";
import { circleDiscs, circleKeepOut, planTurningCircles } from "../turningCircles";

const segDistance = (x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) => {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(a.x + ex * t - x, a.z + ez * t - z);
};

/** How far a prop's centre keeps from a turning circle's paving (props are a unit or two across). */
const PROP_CLEAR = 1.5;
/** A planner's partial layout, as the turning-circle planner reads it (no bounds: no circles). */
const circleLayout = (l: { roads?: LayoutModel["roads"]; lots: LayoutModel["lots"]; landmarks?: LayoutModel["landmarks"]; bounds?: LayoutModel["bounds"] }) => ({ roads: l.roads ?? [], lots: l.lots, landmarks: l.landmarks ?? [], bounds: l.bounds });
import { buildingFootprints } from "./footprints";
import { PLAYER_SCALE } from "./state";
import { DOOR_PATH_WIDTH, onDoorPath } from "../doorPaths";
import { greenBenches, greenGateLamps, greenHeartCanopy, greenRing } from "../greenPlan";

/** One placed GLB prop: asset name, pose, uniform scale and the three tints (wall slot, roof slot, accent slot). */
export interface PropItem {
  asset: string;
  x: number;
  z: number;
  rotationY: number;
  scale: number;
  wall: string;
  roof: string;
  accent: string;
}

const size = (name: string) => PROP_ASSETS.find((a) => a.name === name) ?? PROP_ASSETS[0];
const pick = <T,>(list: readonly T[], seed: string): T => list[hash32(seed) % list.length];
const WHITE_ROCK = "#ffffff";
const ROOFS = ["#E0402C", "#2F78E0", "#1FB5A8", "#9A4FBF", "#FF9A1F"] as const;
const ACCENTS = ["#E0402C", "#1FB5A8", "#2F78E0", "#FF9A1F", "#9A4FBF"] as const;

/**
 * Turns the old decor plan (positions, sizes and colors the collision footprints are built from) into GLB props. The decor item's scale is
 * written for the old unit-size kit pieces, so each kind converts it to a uniform scale that keeps the same footprint (trees a little bigger).
 */
export function decorToProps(items: readonly DecorItem[]): PropItem[] {
  const out: PropItem[] = [];
  for (const it of items) {
    const seed = `${it.piece}:${it.x.toFixed(1)}:${it.z.toFixed(1)}`;
    let asset: string;
    let scale: number;
    switch (it.piece) {
      case "tree_round":
        asset = pick(["tree-oak-a", "tree-oak-b", "tree-oak-c"], seed);
        scale = (it.scale[0] * 1.5) / size(asset).width;
        break;
      case "tree_pine":
        asset = pick(["tree-pine-a", "tree-pine-b"], seed);
        scale = (it.scale[1] * 1.3) / size(asset).height;
        break;
      case "bush":
        asset = pick(["bush-a", "bush-b"], seed);
        scale = (it.scale[0] * 1.2) / size(asset).width;
        break;
      case "lamp":
        asset = "lamp";
        scale = (it.scale[1] * 1.6) / size(asset).height;
        break;
      case "fence":
      case "well":
      case "fountain":
        asset = it.piece;
        scale = it.scale[0] / size(asset).width;
        break;
      case "stall":
        asset = "stall";
        scale = (it.scale[0] * 1.1) / size(asset).width;
        break;
      case "flowerbed":
        asset = "flowers-a";
        scale = it.scale[0] / size(asset).width;
        break;
      default:
        continue;
    }
    out.push({ asset, x: it.x, z: it.z, rotationY: it.rotationY, scale, wall: it.color, roof: pick(ROOFS, seed + "r"), accent: pick(ACCENTS, seed + "a") });
    // A boulder at the foot of about one tree in five; it sits just outside the trunk's footprint.
    if ((it.piece === "tree_round" || it.piece === "tree_pine") && hash32(seed + "#rock") % 5 === 0) {
      const rock = pick(["rock-a", "rock-b"], seed + "#r");
      const a = (hash32(seed + "#ra") % 628) / 100;
      out.push({ asset: rock, x: it.x + Math.cos(a) * it.scale[0] * 0.9, z: it.z + Math.sin(a) * it.scale[0] * 0.9, rotationY: a, scale: (it.scale[0] * 0.5) / size(rock).width, wall: WHITE_ROCK, roof: WHITE_ROCK, accent: WHITE_ROCK });
    }
  }
  return out;
}

const WHITE = "#ffffff";
const HAY = "#ffffff";

/** Plans are pure functions of the layout and their arguments; a big town asks for each several times (scene plan, props, audit). */
const planCache = new WeakMap<object, Map<string, unknown>>();
function cached<T>(lots: object, key: string, make: () => T): T {
  let m = planCache.get(lots);
  if (!m) planCache.set(lots, (m = new Map()));
  if (!m.has(key)) m.set(key, make());
  return m.get(key) as T;
}

/** As planned, less anything standing in a turning circle (D-095). */
export function planExtras(layout: Pick<LayoutModel, "lots" | "landmarks"> & Partial<Pick<LayoutModel, "roads" | "bounds">>, scale: number): PropItem[] {
  return cached(layout.lots, `extras:${scale}`, () => planExtrasFree(layout, scale));
}

function planExtrasFree(layout: Pick<LayoutModel, "lots" | "landmarks"> & Partial<Pick<LayoutModel, "roads" | "bounds">>, scale: number): PropItem[] {
  const inCircle = circleKeepOut(planTurningCircles(circleLayout(layout)));
  const roads = layout.roads;
  const onWalk = roads ? onDoorPath({ ...layout, roads }) : () => false;
  return planExtrasAll(layout, scale, onWalk).filter((it) => !inCircle(it.x, it.z, PROP_CLEAR));
}

/**
 * Extra street furniture the old plan never had, placed from the layout alone: benches round the square, crates by shops,
 * haystacks and carts by barns. Each sits just in front of its lot, to one side of the door, so it never blocks the way in.
 */
function planExtrasAll(layout: Pick<LayoutModel, "lots" | "landmarks">, scale: number, onWalk: (x: number, z: number, r: number) => boolean): PropItem[] {
  const out: PropItem[] = [];
  // The square's benches and lamps belong to the market plan (`marketProps`).
  for (const lot of layout.lots) {
    const arche = lot.style.archetype;
    if (arche !== "shop" && arche !== "barn" && arche !== "workshop") continue;
    const h = hash32(lot.fileId + "#extra");
    if (h % 3 !== 0) continue;
    const fx = Math.sin(lot.rotationY);
    const fz = Math.cos(lot.rotationY);
    const first = h % 2 === 0 ? 1 : -1;
    // Against the house's own front wall (not the lot edge, which can be metres away across a lawn): style brief defect 5, props only in context.
    const model = pickAsset(lot);
    const k = fitScale(model, lot);
    const front = Math.max(model.depth * k * 0.5, model.doorZ * k) + 0.55 * scale;
    const at = (side: number) => ({ x: lot.x + fx * front + fz * side * model.width * k * 0.3, z: lot.z + fz * front - fx * side * model.width * k * 0.3 });
    // The other side of the door when the garden walk (D-103) runs past the first; none when it runs past both.
    const spot = [at(first), at(-first)].find((p) => !onWalk(p.x, p.z, 0.6 * scale));
    if (!spot) continue;
    const { x, z } = spot;
    const asset = arche === "barn" ? (h % 2 === 0 ? "haystack" : "cart") : "crates";
    out.push({ asset, x, z, rotationY: lot.rotationY + ((h % 7) - 3) * 0.1, scale, wall: WHITE, roof: WHITE, accent: HAY });
  }
  return out;
}

/** Is (x, z) inside a lot's footprint grown by `pad`? Lots are rotated rectangles. */
function insideLot(lot: LayoutModel["lots"][number], x: number, z: number, pad: number): boolean {
  const dx = x - lot.x;
  const dz = z - lot.z;
  const c = Math.cos(lot.rotationY);
  const s = Math.sin(lot.rotationY);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.abs(lx) < lot.width / 2 + pad && Math.abs(lz) < lot.length / 2 + pad;
}

/** As planned, less anything standing in a turning circle (D-095). */
export function planStreetside(layout: Pick<LayoutModel, "roads" | "lots">, scale: number, max: number): PropItem[] {
  return cached(layout.lots, `street:${scale}:${max}`, () => planStreetsideFree(layout, scale, max));
}

function planStreetsideFree(layout: Pick<LayoutModel, "roads" | "lots">, scale: number, max: number): PropItem[] {
  const inCircle = circleKeepOut(planTurningCircles(circleLayout(layout)));
  return planStreetsideAll(layout, scale, max).filter((it) => !inCircle(it.x, it.z, PROP_CLEAR));
}

/**
 * Furniture along the streets, so a road reads as part of an old town: lamp posts on alternating sides at an even spacing, with benches, flower
 * beds and crates between them. Stations are walked along each street's own polyline, offset to the verge, and any spot inside a lot is skipped.
 * `max` caps the total (the quality tier's decor budget).
 */
function planStreetsideAll(layout: Pick<LayoutModel, "roads" | "lots">, scale: number, max: number): PropItem[] {
  const out: PropItem[] = [];
  if (max <= 0) return out;
  const spacing = 9 * scale;
  const roads = townStreets(layout).filter((r) => r.kind !== "bridge");
  // The market square has its own furniture: no street furniture inside it.
  const landmarks = (layout as Partial<LayoutModel>).landmarks;
  const sq = landmarks?.find((l) => l.kind === "square");
  const plaza = sq && landmarks ? { x: sq.x, z: sq.z, r: plazaRadius({ lots: layout.lots, landmarks }) + 1.5 } : null;
  const nearRoads = streetIndex(roads);
  const onWalk = onDoorPath(layout);
  const widest = Math.max(0, ...roads.map((r) => r.width));
  /** Is (x, z) on the carriageway of some street other than `id` (a crossing street)? */
  const onOtherRoad = (x: number, z: number, id: string) =>
    nearRoads(x, z, widest / 2 + 0.9 * scale).some((r) => r.id !== id && r.points.some((p, i) => i > 0 && segDistance(x, z, r.points[i - 1], p) < r.width * 0.5 + 0.9 * scale));
  // Lots and placed furniture in grids, so each spot is tested against its neighbours (a big town has thousands of each).
  const CELL_S = 24;
  const key = (i: number, j: number) => i * 73856093 + j * 19349663;
  const lotCells = new Map<number, Array<(typeof layout.lots)[number]>>();
  for (const l of layout.lots) {
    const r = (l.width + l.length) / 2 + 0.4 * scale + 1;
    for (let i = Math.floor((l.x - r) / CELL_S); i <= Math.floor((l.x + r) / CELL_S); i++)
      for (let j = Math.floor((l.z - r) / CELL_S); j <= Math.floor((l.z + r) / CELL_S); j++) (lotCells.get(key(i, j)) ?? lotCells.set(key(i, j), []).get(key(i, j))!).push(l);
  }
  const onLot = (x: number, z: number) => (lotCells.get(key(Math.floor(x / CELL_S), Math.floor(z / CELL_S))) ?? []).some((l) => insideLot(l, x, z, 0.4 * scale));
  const placed = new Map<number, PropItem[]>();
  const tooClose = (x: number, z: number, gap: number) => {
    const ci = Math.floor(x / CELL_S);
    const cj = Math.floor(z / CELL_S);
    const reach = Math.ceil(gap / CELL_S);
    for (let i = ci - reach; i <= ci + reach; i++) for (let j = cj - reach; j <= cj + reach; j++) if ((placed.get(key(i, j)) ?? []).some((o) => Math.hypot(o.x - x, o.z - z) < gap)) return true;
    return false;
  };
  // Every street is furnished first; when that is over the budget the town is thinned evenly, so a big town's streets are all furnished a
  // little more sparsely (D-096), rather than its first streets fully and the rest not at all.
  const stations: Array<{ road: (typeof roads)[number]; n: number; cx: number; cz: number; dx: number; dz: number }> = [];
  /** The street each piece in `out` stands on. */
  const roadOf: string[] = [];
  for (const road of roads) {
    // Short stubs get no furniture, and every street starts its rhythm from the same offset so it reads as planned, not scattered.
    if (road.points.length < 2) continue;
    let carried = spacing * 0.5;
    let n = 0;
    for (let i = 0; i + 1 < road.points.length; i++) {
      const a = road.points[i];
      const b = road.points[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 1e-6) continue;
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      let d = carried;
      for (; d < len; d += spacing) stations.push({ road, n: n++, cx: a.x + dx * d, cz: a.z + dz * d, dx, dz });
      carried = d - len;
    }
  }
  for (let si = 0; si < stations.length; si++) {
    const { road, n, cx, cz, dx, dz } = stations[si];
    const h = hash32(`${road.id}:${n}`);
    // Lamps alternate sides at every station. Between them, a fixed rhythm on the opposite verge: bench, flowers, flowers, crates.
    const side = n % 2 === 0 ? 1 : -1;
    const verge = road.width * 0.5 + 1.1 * scale;
    const kinds: Array<[string, number, number]> = [["lamp", 1, side]];
    const beat = n % 6;
    if (beat === 1) kinds.push(["bench", 0.95, -side]);
    else if (beat === 3) kinds.push(["flowers-a", 1.0, -side]);
    else if (beat === 0 && h % 3 === 0) kinds.push(["crates", 1, -side]);
    for (const [asset, k, sd] of kinds) {
      // Where a garden walk (D-103) meets the footpath the piece steps a little along the verge, so the walk stays open.
      const shift = [0, 1, -1].map((m) => m * (DOOR_PATH_WIDTH / 2 + 1.2 * scale)).find((u) => !onWalk(cx + dx * u - dz * sd * verge, cz + dz * u + dx * sd * verge, PROP_CLEAR));
      if (shift === undefined) continue;
      const x = cx + dx * shift + -dz * sd * verge;
      const z = cz + dz * shift + dx * sd * verge;
      if (plaza && inSquareField({ lots: layout.lots, landmarks: landmarks! }, x, z, 1.5)) continue;
      if (onLot(x, z) || onOtherRoad(x, z, road.id) || tooClose(x, z, asset === "lamp" ? 0.8 * spacing : 1.4 * scale)) continue;
      // Faces the street: the model's front is +Z.
      const rotationY = Math.atan2(cx + dx * shift - x, cz + dz * shift - z);
      const it = { asset, x, z, rotationY, scale: scale * k, wall: WHITE, roof: WHITE, accent: asset === "flowers-a" ? ACCENTS[hash32(road.id) % ACCENTS.length] : WHITE };
      out.push(it);
      roadOf.push(road.id);
      const pk = key(Math.floor(x / CELL_S), Math.floor(z / CELL_S));
      (placed.get(pk) ?? placed.set(pk, []).get(pk)!).push(it);
    }
  }
  if (out.length <= max) return out;
  // Over budget: every street keeps its first piece (a lamp, so no street is left dark: a court's short lanes would otherwise lose all of
  // theirs to an every-k-th cut), then an even spread of the rest (every k-th piece, fractional k), exactly `max` in all, in plan order.
  const keep = new Set<number>();
  const seen = new Set<string>();
  for (let i = 0; i < out.length && keep.size < max; i++) if (!seen.has(roadOf[i])) {
    seen.add(roadOf[i]);
    keep.add(i);
  }
  const rest = out.map((_, i) => i).filter((i) => !keep.has(i));
  const more = max - keep.size;
  for (let j = 0; j < more; j++) keep.add(rest[Math.floor((j * rest.length) / more)]);
  return [...keep].sort((a, b) => a - b).map((i) => out[i]);
}

/** Half sizes of what blocks the courier, per street-side asset (before the item's scale). Flowers are walk-through. */
export const STREETSIDE_BLOCK: Record<string, { hw: number; hd: number }> = { lamp: { hw: 0.1, hd: 0.1 }, bench: { hw: 0.45, hd: 0.2 }, crates: { hw: 0.3, hd: 0.3 } };

/** Half sizes of a district board's posts (before scale); the courier bumps the board but can walk round it. */
export const DISTRICT_SIGN_BLOCK = { hw: 0.9, hd: 0.12 };
const MAX_DISTRICT_SIGNS = 80;

/** A welcome board standing at a district's edge: the folder name (and path) painted on it at runtime. */
export interface DistrictSign extends PropItem {
  text: string;
  path: string;
  folderId: string;
  level: number;
}

/** As planned, less anything standing in a turning circle (D-095). */
export function planDistrictSigns(layout: Pick<LayoutModel, "districts" | "lots" | "roads"> & Partial<Pick<LayoutModel, "bounds">>, scale: number): DistrictSign[] {
  return cached(layout.lots, `signs:${scale}`, () => planDistrictSignsFree(layout, scale));
}

function planDistrictSignsFree(layout: Pick<LayoutModel, "districts" | "lots" | "roads"> & Partial<Pick<LayoutModel, "bounds">>, scale: number): DistrictSign[] {
  const inCircle = circleKeepOut(planTurningCircles(circleLayout(layout)));
  return planDistrictSignsAll(layout, scale).filter((it) => !inCircle(it.x, it.z, PROP_CLEAR));
}

/**
 * One board per district (level 1 and deeper), planted just inside the tile's edge so you read it when you step off the street into the colony.
 * Tries each side (a seeded one first) and five spots along it, keeping the first that is clear of every lot and off every street, and faces
 * outward.
 */
function planDistrictSignsAll(layout: Pick<LayoutModel, "districts" | "lots" | "roads"> & Partial<Pick<LayoutModel, "bounds">>, scale: number): DistrictSign[] {
  const out: DistrictSign[] = [];
  const sign = size("district-sign");
  const k = (scale * 2) / sign.width;
  // Boards stand on the verge, never on a street or its footpath: the streets as walked, carried-on ends and the ring road included (D-090).
  const streets = townStreets(layout).filter((r) => r.kind !== "bridge");
  const inset = 1.1 * scale;
  const districts = layout.districts.filter((d) => d.level >= 1).slice(0, MAX_DISTRICT_SIGNS);
  for (const d of districts) {
    const start = hash32(d.folderId + "#dsign") % 4;
    let placed = false;
    for (let s = 0; s < 4 && !placed; s++) {
      // 0 south (+z), 1 west (-x), 2 north (-z), 3 east (+x); rotation turns the board's +Z front outward.
      const side = (start + s) % 4;
      const alongX = side === 0 || side === 2;
      const span = alongX ? d.width : d.length;
      for (const f of [0.5, 0.3, 0.7, 0.18, 0.82]) {
        const along = (f - 0.5) * span;
        const x = alongX ? d.x + along : d.x + (side === 3 ? 1 : -1) * (d.width / 2 - inset);
        const z = alongX ? d.z + (side === 0 ? 1 : -1) * (d.length / 2 - inset) : d.z + along;
        if (Math.abs(along) > span / 2 - 2 * scale) continue;
        if (layout.lots.some((l) => insideLot(l, x, z, 1.0 * scale))) continue;
        const rot = [0, -Math.PI / 2, Math.PI, Math.PI / 2][side];
        if (boxOnStreet({ x, z, hw: (sign.width * k) / 2, hd: 0.3 * scale, rotationY: rot }, streets, 0.4)) continue;
        // Nested districts share corners; two boards must not stack on each other.
        if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 4 * scale)) continue;
        const rotationY = [0, -Math.PI / 2, Math.PI, Math.PI / 2][side];
        out.push({ asset: "district-sign", x, z, rotationY, scale: k, wall: WHITE, roof: WHITE, accent: ACCENTS[d.tint % ACCENTS.length], text: d.label, path: d.path, folderId: d.folderId, level: d.level });
        placed = true;
        break;
      }
    }
  }
  return out;
}

export interface WindmillPlan {
  x: number;
  z: number;
  rotationY: number;
  scale: number;
}

/**
 * One windmill on the island's rim: the first spot (walking round the rim from a seeded start) that is on land and clear of every lot.
 * Returns null if the town fills the island. Deterministic for a given repo.
 */
export function planWindmill(layout: Pick<LayoutModel, "lots" | "repoId">, island: IslandPlan, scale = 5.5): WindmillPlan | null {
  const clear = scale * 1.4 + 6;
  const start = (hash32(layout.repoId + "#windmill") % 360) * (Math.PI / 180);
  // It stands between the ring road and the shore, never on the road.
  const ring = ringRoad({ width: island.width - 2 * island.margin, depth: island.depth - 2 * island.margin }).points;
  const offRing = (x: number, z: number) => {
    for (let i = 1; i < ring.length; i++) {
      const p = ring[i - 1];
      const q = ring[i];
      const ex = q.x - p.x;
      const ez = q.z - p.z;
      const t = Math.min(1, Math.max(0, ((x - p.x) * ex + (z - p.z) * ez) / (ex * ex + ez * ez || 1)));
      if (Math.hypot(x - (p.x + ex * t), z - (p.z + ez * t)) < RING_WIDTH / 2 + scale * 1.4 + 2) return false;
    }
    return true;
  };
  for (let k = 0; k < 72; k++) {
    const a = start + (k / 72) * Math.PI * 2;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    let t = 0;
    while (isOnIsland(island, dx * (t + 1), dz * (t + 1))) t++;
    const edge = t - scale * 1.4 - 2;
    if (edge < 5) continue;
    const x = dx * edge;
    const z = dz * edge;
    if (layout.lots.some((l) => Math.hypot(l.x - x, l.z - z) < clear + Math.hypot(l.width, l.length) / 2)) continue;
    if (!offRing(x, z)) continue;
    // The door faces the town centre.
    return { x, z, rotationY: Math.atan2(-x, -z), scale };
  }
  return null;
}


/** Plot fences: how far inside the lot edge the fence stands, and how wide the gate is (half width, world units). */
const PLOT_INSET = 0.3;
const GATE_HALF = 2.7;
const PLOT_ARCHETYPES = new Set(["cottage", "townhouse", "cabin", "shop", "workshop"]);

/**
 * Closed plot boundaries with a gate (style brief defect 5): a fence all round the lot, in contiguous segments, with a gap in front of the door.
 * `every` thins it for weaker tiers (1 = every lot, 2 = every second). Returns the drawn items and the footprints the courier bumps into.
 */
export function planPlotFences(layout: Pick<LayoutModel, "lots" | "landmarks"> & Partial<Pick<LayoutModel, "roads" | "bounds">>, scale: number, every: number): { items: PropItem[]; footprints: Footprint[] } {
  const items: PropItem[] = [];
  const footprints: Footprint[] = [];
  if (every <= 0) return { items, footprints };
  // A neighbour's garden walk (D-103) may cross a plot's back or side: that length of fence is left out, a gap where the walk goes through.
  const roads = layout.roads;
  const onWalk = roads ? onDoorPath({ ...layout, roads }) : null;
  const hallId = layout.landmarks.find((l) => l.kind === "town_hall")?.refId;
  const base = size("fence").width;
  for (const lot of layout.lots) {
    if (!PLOT_ARCHETYPES.has(lot.style.archetype) || lot.fileId === hallId) continue;
    if (hash32(`${lot.fileId}#plot`) % every !== 0) continue;
    const hx = lot.width / 2 - PLOT_INSET;
    const hz = lot.length / 2 - PLOT_INSET;
    if (hx < 2 || hz < 2) continue;
    const c = Math.cos(lot.rotationY);
    const sn = Math.sin(lot.rotationY);
    const door = doorWorld(lot);
    // Door position in the lot's own frame, to centre the gate on it.
    const ddx = door ? door.x - lot.x : 0;
    const ddz = door ? door.z - lot.z : 0;
    const doorLx = door ? ddx * c - ddz * sn : 0;
    const sides: Array<{ along: "x" | "z"; fixed: number; half: number; gate: boolean }> = [
      { along: "x", fixed: hz, half: hx, gate: true },
      { along: "x", fixed: -hz, half: hx, gate: false },
      { along: "z", fixed: hx, half: hz, gate: false },
      { along: "z", fixed: -hx, half: hz, gate: false },
    ];
    for (const sd of sides) {
      const len = sd.half * 2;
      const n = Math.max(1, Math.round(len / 4));
      const seg = len / n;
      // The segment nearest the door is always dropped, so a short front side still gets a visible gate.
      const gateIdx = sd.gate ? Math.min(n - 1, Math.max(0, Math.floor((doorLx + sd.half) / seg))) : -1;
      for (let i = 0; i < n; i++) {
        const t = -sd.half + seg * (i + 0.5);
        if (sd.gate && (i === gateIdx || Math.abs(t - doorLx) < GATE_HALF + seg * 0.5 - 0.4)) continue;
        const lx = sd.along === "x" ? t : sd.fixed;
        const lz = sd.along === "x" ? sd.fixed : t;
        const x = lot.x + lx * c + lz * sn;
        const z = lot.z - lx * sn + lz * c;
        const rot = lot.rotationY + (sd.along === "x" ? 0 : Math.PI / 2);
        if (onWalk && [-0.5, -0.25, 0, 0.25, 0.5].some((u) => onWalk(x + Math.cos(rot) * seg * u, z - Math.sin(rot) * seg * u, 0.2))) continue;
        items.push({ asset: "fence", x, z, rotationY: rot, scale: (seg * 1.02) / base, wall: WHITE, roof: WHITE, accent: WHITE });
        footprints.push({ x, z, hw: seg / 2, hd: 0.25, rotationY: rot, kind: "fence" });
      }
    }
  }
  void scale;
  return { items, footprints };
}

/** Plot fences by decor budget: none on the low tier, every second lot on medium, every lot on high. */
export const plotFenceEvery = (decorBudget: number): number => (decorBudget >= 6000 ? 1 : decorBudget >= 3000 ? 2 : 0);

/**
 * One tidy paddock per meadow (see `planMeadows`): a rail fence round a lawn with a gate facing the nearest street, two haystacks in
 * the back corners, then flower beds, hedges and a boulder set outside the fence in mirrored pairs. All positions are fixed slots in the
 * paddock's own frame, turned to the street, so nothing overlaps and everything lines up.
 */
export function planMeadowProps(meadows: ReadonlyArray<Meadow>, scale: number): PropItem[] {
  const out: PropItem[] = [];
  const { hx, hz } = PADDOCK;
  const base = size("fence").width;
  meadows.forEach((m, mi) => {
    const leaf = PALETTE.foliage[hash32(`leaf:${mi}`) % PALETTE.foliage.length];
    const at = (asset: string, lx: number, lz: number, turn: number, k: number, accent = WHITE) => {
      const p = paddockToWorld(m, lx, lz);
      // Hedges take a palette green in the wall slot, like every other bush; the rest stay untinted.
      out.push({ asset, x: p.x, z: p.z, rotationY: m.rot + turn, scale: k, wall: asset.startsWith("bush") ? leaf : WHITE, roof: WHITE, accent });
    };
    const sides: Array<{ along: "x" | "z"; fixed: number; half: number; gate: boolean }> = [
      { along: "x", fixed: hz, half: hx, gate: true },
      { along: "x", fixed: -hz, half: hx, gate: false },
      { along: "z", fixed: hx, half: hz, gate: false },
      { along: "z", fixed: -hx, half: hz, gate: false },
    ];
    for (const sd of sides) {
      const len = sd.half * 2;
      // An odd count on the gate side leaves a middle segment to drop for the gate.
      const n = sd.gate ? 3 : Math.max(2, Math.round(len / 4.5));
      const seg = len / n;
      for (let i = 0; i < n; i++) {
        if (sd.gate && i === 1) continue;
        const t = -sd.half + seg * (i + 0.5);
        at("fence", sd.along === "x" ? t : sd.fixed, sd.along === "x" ? sd.fixed : t, sd.along === "x" ? 0 : Math.PI / 2, (seg * 1.02) / base);
      }
    }
    const turn = (hash32(`stack:${mi}`) % 2) * (Math.PI / 2);
    at("haystack", -hx + 1.8, -hz + 1.7, turn, scale * 1.15, HAY);
    at("haystack", hx - 1.8, -hz + 1.7, turn, scale * 1.15, HAY);
    // Outside the fence: flower beds beside the gate corners, hedges at the back corners, one boulder by the gate.
    at("flowers-a", -hx - 2.6, hz - 0.8, 0, scale * 1.1);
    at("flowers-a", hx + 2.6, hz - 0.8, 0, scale * 1.1);
    const bush = hash32(`bush:${mi}`) % 2 === 0 ? "bush-a" : "bush-b";
    at(bush, -hx - 2.4, -hz + 0.6, 0, scale * 1.2);
    at(bush, hx + 2.4, -hz + 0.6, 0, scale * 1.2);
    // A cottage border along the front rails (D-117), either side of the gate: tall clumps that stand up against the fence.
    for (const side of [-1, 1]) for (const lx of [2.9, 4.4, 5.9]) at("flowers-b", side * lx, hz + 0.75, (hash32(`border:${mi}:${side}:${lx}`) % 6) * 1.05, scale * 1.1, ACCENTS[hash32(`border:${mi}`) % ACCENTS.length]);
    at(hash32(`rock:${mi}`) % 2 === 0 ? "rock-a" : "rock-b", hx * 0.55, hz + 2.5, (hash32(`rockturn:${mi}`) % 6) * 0.5, scale * 1.2, WHITE_ROCK);
  });
  return out;
}

/**
 * The paddocks' rails and haystacks as solid boxes (D-117): the courier walks round a paddock or in through its gate, never through
 * the rails. A rail's length comes back from its drawn scale (`planMeadowProps` stretches the fence model to each segment).
 */
export function paddockFootprints(meadows: ReadonlyArray<Meadow>, scale: number): Footprint[] {
  const base = size("fence").width;
  const hay = size("haystack");
  return planMeadowProps(meadows, scale).flatMap((it): Footprint[] => {
    if (it.asset === "fence") return [{ x: it.x, z: it.z, hw: (it.scale * base) / 2.04, hd: 0.25, rotationY: it.rotationY, kind: "fence" }];
    if (it.asset === "haystack") return [{ x: it.x, z: it.z, hw: (hay.width * it.scale) / 2, hd: (hay.depth * it.scale) / 2, rotationY: it.rotationY, kind: "tree" }];
    return [];
  });
}

const meadowCache = new WeakMap<object, Map<number, Meadow[]>>();

/** The paddocks for a town at a decor budget (one per 60 budget), clear of the decor that is really drawn. Cached so the props and the cattle always agree. */
export function meadowsFor(layout: LayoutModel, budget: number): Meadow[] {
  const per = meadowCache.get(layout) ?? meadowCache.set(layout, new Map()).get(layout)!;
  const hit = per.get(budget);
  if (hit) return hit;
  const extra = [
    ...walkDecor(layout, budget).map((d) => ({ x: d.x, z: d.z, r: Math.max(d.scale[0], d.scale[2], 1) * 0.9 + 1.5 })),
    ...circleDiscs(planTurningCircles(layout)),
    // A paddock never goes on a green (it is a park, planned on its own).
    ...townGreens(layout).map((g) => ({ x: g.x, z: g.z, r: Math.hypot(g.width ?? 0, g.length ?? 0) / 2 + 2 })),
  ];
  const out = planMeadows(layout, Math.round(budget / 120), extra);
  per.set(budget, out);
  return out;
}

const allPropsCache = new WeakMap<object, Map<number, PropItem[]>>();
const yardCache = new WeakMap<object, Map<number, PropItem[]>>();

/** The scenery that is not yard planting: decor groves, extras, signs, street furniture, plot fences and paddocks. */
/**
 * The walk world's decor: the town's scenery plan without its market stalls and square lamps, which the market plan replaces (D-086).
 */
export function walkDecor(layout: LayoutModel, budget: number): ReturnType<typeof planDecor> {
  const m = planMarket(layout);
  const inCircle = circleKeepOut(planTurningCircles(layout));
  const onWalk = onDoorPath(layout);
  const kept = planDecor(layout, budget).filter(
    (i) =>
      i.piece !== "stall" &&
      // The market plans its own field (D-108): of the town's decor only its fountain stands there.
      !(m && i.piece !== "fountain" && inSquareField(layout, i.x, i.z, 1)) &&
      !inCircle(i.x, i.z, 1.2 * Math.max(i.scale[0], i.scale[2], 1)) &&
      // A green is planted as a park of its own (planGreenProps).
      !inGreen(layout, i.x, i.z, Math.max(i.scale[0], i.scale[2], 1)) &&
      !onWalk(i.x, i.z, 0.6 * Math.max(i.scale[0], i.scale[2], 1)),
  );
  // Each neighbourhood square (D-111) has a fountain of its own in its round, sized like the market's.
  if (budget <= 0) return kept;
  const more = planMarkets(layout)
    .slice(1)
    .map((p) => ({ piece: "fountain" as const, x: p.x, z: p.z, rotationY: 0, scale: [p.fountainR * 2, p.fountainR * 2 * 0.55, p.fountainR * 2] as [number, number, number], color: WHITE }));
  return [...kept, ...more];
}

/**
 * The market's furniture and planting as props from the shared kit (D-108): benches, lamps, the trees and flowers of its raised beds,
 * and the trees, shrubs and flower beds of its verge.
 */
export function marketProps(layout: LayoutModel): PropItem[] {
  return planMarkets(layout).flatMap((m, n) => squareProps(m, n === 0 ? "market" : `market${n}`));
}

function squareProps(m: MarketPlan, tag: string): PropItem[] {
  const lampScale = (3.2 * 1.6) / size("lamp").height;
  const foliage = (seed: string) => PALETTE.foliage[hash32(seed) % PALETTE.foliage.length];
  const tree = (x: number, z: number, seed: string, canopy: number): PropItem => {
    const asset = pick(["tree-oak-a", "tree-oak-b", "tree-oak-c"], seed);
    return { asset, x, z, rotationY: (hash32(seed) % 628) / 100, scale: canopy / size(asset).width, wall: foliage(seed), roof: WHITE, accent: WHITE };
  };
  const flowers = (x: number, z: number, seed: string, toward: number): PropItem => ({ asset: "flowers-a", x, z, rotationY: toward, scale: PLAYER_SCALE, wall: WHITE, roof: WHITE, accent: ACCENTS[hash32(seed) % ACCENTS.length] });
  const clump = (x: number, z: number, accent: string, turn: number): PropItem => ({ asset: "flowers-b", x, z, rotationY: turn, scale: PLAYER_SCALE, wall: WHITE, roof: WHITE, accent });
  const out: PropItem[] = [
    ...m.benches.map((b) => ({ asset: "bench", x: b.x, z: b.z, rotationY: b.rotationY, scale: PLAYER_SCALE, wall: WHITE, roof: WHITE, accent: WHITE })),
    ...m.lamps.map((l) => ({ asset: "lamp", x: l.x, z: l.z, rotationY: 0, scale: lampScale, wall: WHITE, roof: WHITE, accent: WHITE })),
  ];
  m.islands.forEach((b, i) => {
    const seed = `${tag}:bed:${i}`;
    const toward = Math.atan2(m.x - b.x, m.z - b.z);
    if (b.kind === "tree") out.push(tree(b.x, b.z, seed, Math.min(7, b.r * 1.7)));
    if (b.kind === "sculpture") return;
    // Planted out like a kyari (D-116): rings of flower clumps an even step apart, each ring one colour, from the middle to just inside
    // the brick edge; a tree's bed has one ring round the edge, the trunk standing in grass.
    const STEP = 1.15;
    const first = hash32(seed) % ACCENTS.length;
    const radii = b.kind === "tree" ? [b.r - 0.75] : Array.from({ length: Math.floor((b.r - 0.75) / STEP) + 1 }, (_, k) => k * STEP);
    radii.forEach((ring, k) => {
      const n = ring < 0.01 ? 1 : Math.max(3, Math.round((2 * Math.PI * ring) / STEP));
      const accent = ACCENTS[(first + k) % ACCENTS.length];
      for (let j = 0; j < n; j++) {
        const a = (j / n) * Math.PI * 2 + k * 0.35;
        out.push(clump(b.x + Math.cos(a) * ring, b.z + Math.sin(a) * ring, accent, a + toward));
      }
    });
  });
  m.verge.forEach((v, i) => {
    const seed = `${tag}:verge:${i}`;
    if (v.kind === "tree") out.push(tree(v.x, v.z, seed, 5.6 + (hash32(seed) % 3) * 0.5));
    else if (v.kind === "bush") {
      const asset = pick(["bush-a", "bush-b"], seed);
      out.push({ asset, x: v.x, z: v.z, rotationY: (hash32(seed) % 628) / 100, scale: 2.2 / size(asset).width, wall: foliage(seed), roof: WHITE, accent: WHITE });
    } else out.push(flowers(v.x, v.z, seed, Math.atan2(m.x - v.x, m.z - v.z)));
  });
  return out;
}

/** The greens of a town's courts (D-102). */
export const townGreens = (layout: Pick<LayoutModel, "landmarks">) => layout.landmarks.filter((l) => l.kind === "green" && l.width && l.length);

/** True where a disc of radius r reaches into a green (its open ground, kept for its own planting, not the lawn lattice or a paddock). */
export function inGreen(layout: Pick<LayoutModel, "landmarks">, x: number, z: number, r: number): boolean {
  return townGreens(layout).some((g) => Math.abs(x - g.x) < (g.width ?? 0) / 2 + r && Math.abs(z - g.z) < (g.length ?? 0) / 2 + r);
}

/**
 * A court's green (D-102), laid out as a small park, never a scatter: a ring of trees round its edge with a gap where each lane comes in
 * (north and south), a lamp either side of each gap, benches on an inner ring facing the middle, and in the middle one big tree in a ring
 * of flower beds, the green's landmark from down the lane. Sizes follow the green, which follows the folder's number of houses.
 */
export function planGreenProps(layout: Pick<LayoutModel, "landmarks">, scale: number): PropItem[] {
  const out: PropItem[] = [];
  const foliage = (seed: string) => PALETTE.foliage[hash32(seed) % PALETTE.foliage.length];
  const lampScale = (3.2 * 1.6) / size("lamp").height;
  const oak = (x: number, z: number, seed: string, canopy: number): PropItem => {
    const asset = pick(["tree-oak-a", "tree-oak-b", "tree-oak-c"], seed);
    return { asset, x, z, rotationY: (hash32(seed) % 628) / 100, scale: canopy / size(asset).width, wall: foliage(seed), roof: WHITE, accent: WHITE };
  };
  for (const g of townGreens(layout)) {
    const facing = (x: number, z: number) => Math.atan2(g.x - x, g.z - z);
    for (const t of greenRing(g)) {
      const seed = `${g.id}:ring:${t.side}:${t.k}`;
      out.push(oak(t.x, t.z, seed, 5.2 + (hash32(seed) % 4) * 0.4));
    }
    for (const l of greenGateLamps(g)) out.push({ asset: "lamp", x: l.x, z: l.z, rotationY: 0, scale: lampScale, wall: WHITE, roof: WHITE, accent: WHITE });
    for (const b of greenBenches(g)) out.push({ asset: "bench", x: b.x, z: b.z, rotationY: facing(b.x, b.z), scale, wall: WHITE, roof: WHITE, accent: WHITE });
    // The middle: one big tree, flower beds round it.
    const canopy = greenHeartCanopy(g);
    out.push(oak(g.x, g.z, `${g.id}:heart`, canopy));
    const fr = canopy * 0.5 + 2.2;
    const beds = 6;
    for (let i = 0; i < beds; i++) {
      const a = (i / beds) * Math.PI * 2 + Math.PI / beds;
      const x = g.x + Math.cos(a) * fr;
      const z = g.z + Math.sin(a) * fr;
      out.push({ asset: "flowers-a", x, z, rotationY: facing(x, z), scale, wall: WHITE, roof: WHITE, accent: ACCENTS[hash32(`${g.id}:bed`) % ACCENTS.length] });
    }
  }
  return out;
}

/** The greens' planting, less any piece a turning circle needs (a lane may end in a circle beside a green). */
function greenPropsClear(layout: LayoutModel): PropItem[] {
  const inCircle = circleKeepOut(planTurningCircles(layout));
  return planGreenProps(layout, PLAYER_SCALE).filter((it) => !inCircle(it.x, it.z, 1.2 * Math.max(1, it.scale)));
}

function baseProps(layout: LayoutModel, budget: number): PropItem[] {
  return [
    ...decorToProps(walkDecor(layout, budget)),
    ...(budget > 0 ? [...marketProps(layout), ...planExtras(layout, PLAYER_SCALE), ...planDistrictSigns(layout, PLAYER_SCALE), ...planStreetside(layout, PLAYER_SCALE, Math.round(budget / 8)), ...planPlotFences(layout, PLAYER_SCALE, plotFenceEvery(budget)).items, ...planMeadowProps(meadowsFor(layout, budget), PLAYER_SCALE), ...greenPropsClear(layout)] : []),
  ];
}

/** Every scenery prop the PropLayer draws (without the windmill), cached so the layer, the traffic plan and the tests all see one list. */
export function allProps(layout: LayoutModel, budget: number): PropItem[] {
  const per = allPropsCache.get(layout) ?? allPropsCache.set(layout, new Map()).get(layout)!;
  const hit = per.get(budget);
  if (hit) return hit;
  const base = baseProps(layout, budget);
  const items = budget > 0 ? [...base, ...yardProps(layout, budget, base)] : base;
  per.set(budget, items);
  return items;
}

/** Yard planting of a town at a decor budget (the part of `allProps` after the base scenery). */
export function yardPropsFor(layout: LayoutModel, budget: number): PropItem[] {
  allProps(layout, budget);
  return yardCache.get(layout)?.get(budget) ?? [];
}

const LAWN_STEP = 17;
/** A fruit tree's canopy against the shade tree that would have stood there. */
const FRUIT_TREE_SIZE = 0.8;
const PINE_BLOCK = 4;

/**
 * Planting for the open ground between the houses, so no lawn is blank. Two orderly rules, never a scatter:
 *  1. Every house gets a tree in its back yard (behind the door side) and shrubs against its side walls, all turned with the house.
 *  2. The lawns between districts get an even lattice, a tree, a shrub, then a gap, in rows, one species mix per 60-unit block.
 * Each piece must clear every house wall, street, landmark, existing prop and earlier yard piece by its own drawn size. Taken in hashed
 * rank order and cut at `budget * 0.7`, so a smaller budget is always a subset of a bigger one.
 */
function yardProps(layout: LayoutModel, budget: number, base: readonly PropItem[]): PropItem[] {
  const per = yardCache.get(layout) ?? yardCache.set(layout, new Map()).get(layout)!;
  const hit = per.get(budget);
  if (hit) return hit;
  const hallId = layout.landmarks.find((l) => l.kind === "town_hall")?.refId;
  const houses = buildingFootprints(layout.lots, hallId);
  const houseWorld = indexFootprints(houses);
  const streets = obstacleIndex({ roads: layout.roads, landmarks: layout.landmarks, lots: [], bounds: layout.bounds }, 2.2, true);
  const props = propKeepOut(base);
  const square = layout.landmarks.find((l) => l.kind === "square");
  const plaza = square ? plazaRadius(layout) + 3 : 0;
  const halfW = layout.bounds.width / 2 - 10;
  const halfD = layout.bounds.depth / 2 - 10;
  const placed: PropItem[] = [];
  const placedKeep = new Map<string, Array<{ x: number; z: number; r: number }>>();
  const CELL_Y = 12;
  const hereKey = (x: number, z: number) => `${Math.floor(x / CELL_Y)},${Math.floor(z / CELL_Y)}`;
  /** Drawn radius of a piece (canopy or shrub). */
  const reachOf = (it: PropItem) => 0.5 * it.scale * size(it.asset).width * (it.asset.startsWith("tree-pine") ? 0.8 : 0.9);
  const inCircle = circleKeepOut(planTurningCircles(layout));
  const onWalk = onDoorPath(layout);
  const fits = (it: PropItem): boolean => {
    const r = reachOf(it);
    if (inCircle(it.x, it.z, r)) return false;
    // A green has its own planting (planGreenProps): no lattice or back-yard tree reaches into it.
    if (inGreen(layout, it.x, it.z, r)) return false;
    // A garden walk (D-103) stays open: a canopy may lean over it, a trunk or shrub may not stand on it.
    if (onWalk(it.x, it.z, r * 0.6)) return false;
    if (Math.abs(it.x) > halfW || Math.abs(it.z) > halfD) return false;
    if (plaza && inSquareField(layout, it.x, it.z, r + 1)) return false;
    // Walls: the canopy may overhang a roof edge a little, a trunk may not touch the wall.
    if (houseWorld.near(it.x, it.z, r * 0.7 + 1.2).some((f) => pushOut(f, it.x, it.z, r * 0.7 + 1.2) !== null)) return false;
    if (streets(it.x, it.z) || props(it.x, it.z, r * 0.8)) return false;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of placedKeep.get(`${Math.floor(it.x / CELL_Y) + i},${Math.floor(it.z / CELL_Y) + j}`) ?? []) if (Math.hypot(it.x - o.x, it.z - o.z) < o.r + r + 0.6) return false;
    return true;
  };
  const commit = (it: PropItem) => {
    placed.push(it);
    const k = hereKey(it.x, it.z);
    (placedKeep.get(k) ?? placedKeep.set(k, []).get(k)!).push({ x: it.x, z: it.z, r: reachOf(it) });
  };
  const candidates: Array<{ rank: number; items: PropItem[] }> = [];
  const foliageOf = (seed: string) => PALETTE.foliage[hash32(seed) % PALETTE.foliage.length];
  const oak = (x: number, z: number, seed: string, canopy: number, turn: number): PropItem => {
    const asset = pick(["tree-oak-a", "tree-oak-b", "tree-oak-c"], seed);
    return { asset, x, z, rotationY: turn, scale: canopy / size(asset).width, wall: foliageOf(seed + "#c"), roof: pick(ROOFS, seed + "r"), accent: pick(ACCENTS, seed + "a") };
  };
  // A fruit tree (D-118) is smaller than a shade tree, so its fruit hangs where a passer-by can reach it.
  const fruitTree = (x: number, z: number, seed: string, canopy: number, turn: number): PropItem => ({ asset: "tree-fruit", x, z, rotationY: turn, scale: (canopy * FRUIT_TREE_SIZE) / size("tree-fruit").width, wall: foliageOf(seed + "#c"), roof: WHITE, accent: WHITE });
  const shade = (x: number, z: number, seed: string, canopy: number, turn: number, share: number): PropItem => (hash32(seed + "#fruit") % share === 0 ? fruitTree : oak)(x, z, seed, canopy, turn);
  const pine = (x: number, z: number, seed: string, height: number, turn: number): PropItem => {
    const asset = pick(["tree-pine-a", "tree-pine-b"], seed);
    return { asset, x, z, rotationY: turn, scale: height / size(asset).height, wall: PALETTE.foliage[3], roof: pick(ROOFS, seed + "r"), accent: pick(ACCENTS, seed + "a") };
  };
  const shrub = (x: number, z: number, seed: string, width: number, turn: number): PropItem => {
    const asset = pick(["bush-a", "bush-b"], seed);
    return { asset, x, z, rotationY: turn, scale: width / size(asset).width, wall: foliageOf(seed + "#c"), roof: WHITE, accent: WHITE };
  };

  // 1. House yards.
  layout.lots.forEach((lot, i) => {
    const h = houses[i];
    const c = Math.cos(lot.rotationY);
    const sn = Math.sin(lot.rotationY);
    const at = (lx: number, lz: number) => ({ x: lot.x + lx * c + lz * sn, z: lot.z - lx * sn + lz * c });
    const seed = `${lot.fileId}#yard`;
    const hh = hash32(seed);
    const items: PropItem[] = [];
    // Back yard: a tree centred behind the house, its size varied by the house's own hash.
    const canopy = 5 + (hh % 5) * 0.4;
    const treePos = at(((hh >> 4) % 5 - 2) * 0.5, -(h.hd + 2.4 + canopy * 0.35));
    // Every second back yard grows a fruit tree.
    items.push(hh % 7 === 0 ? pine(treePos.x, treePos.z, seed, 7.5 + (hh % 3), lot.rotationY) : shade(treePos.x, treePos.z, seed, canopy, lot.rotationY, 2));
    // Foundation shrubs against the side walls, towards the back so the door and its path stay open.
    for (const side of [-1, 1]) {
      if ((hash32(`${seed}:${side}`) % 10) >= 7) continue;
      const p = at(side * (h.hw + 1.5), -h.hd * 0.35);
      items.push(shrub(p.x, p.z, `${seed}:${side}`, 2.6, lot.rotationY));
    }
    candidates.push({ rank: hash32(seed + "#rank"), items });
  });

  // 2. Lawn lattice: rows a fixed step apart; tree, shrub, gap along each row, rows offset so trees do not line up into walls.
  for (let gx = -halfW, i = 0; gx <= halfW; gx += LAWN_STEP, i++) {
    for (let gz = -halfD, j = 0; gz <= halfD; gz += LAWN_STEP, j++) {
      const beat = (i + j * 2) % 3;
      if (beat === 2) continue;
      const block = `${Math.floor(gx / 60)}:${Math.floor(gz / 60)}`;
      const seed = `lawn:${Math.round(gx)}:${Math.round(gz)}`;
      const pineBlock = hash32(`pine:${block}`) % PINE_BLOCK === 0;
      const turn = (hash32(seed) % 628) / 100;
      const item = beat === 0 ? (pineBlock ? pine(gx, gz, seed, 8 + (hash32(seed) % 3), turn) : shade(gx, gz, seed, 5.5 + (hash32(seed) % 4) * 0.4, turn, 4)) : shrub(gx, gz, seed, 2.8, turn);
      candidates.push({ rank: hash32(seed + "#rank"), items: [item] });
    }
  }

  candidates.sort((a, b) => a.rank - b.rank);
  const cap = Math.round(budget * 0.7);
  for (const cand of candidates) {
    if (placed.length >= cap) break;
    for (const it of cand.items) if (fits(it)) commit(it);
  }
  per.set(budget, placed);
  return placed;
}

/** What blocks the courier for yard planting: a trunk for trees, the shrub body for hedges (canopies overhead are walk-under). */
export function yardFootprints(items: readonly PropItem[]): Footprint[] {
  return items.map((it) => {
    const w = it.scale * size(it.asset).width;
    const r = it.asset.startsWith("bush") ? 0.36 * w : it.asset.startsWith("tree-pine") ? 0.09 * w : 0.07 * w;
    return { x: it.x, z: it.z, hw: r, hd: r, rotationY: it.rotationY, kind: "tree" as const };
  });
}

/**
 * A keep-out test over the DRAWN size of props (half the larger side of the model's box), so things that are placed later, like parked
 * vehicles, never land under a canopy, on a flower bed or against a bench. `r` is the radius of what wants to stand there.
 */
export function propKeepOut(items: readonly PropItem[], extra: ReadonlyArray<{ x: number; z: number; r: number }> = []): (x: number, z: number, r: number) => boolean {
  const CELL_SIZE = 16;
  const grid = new Map<string, Array<{ x: number; z: number; r: number }>>();
  const put = (d: { x: number; z: number; r: number }) => {
    for (let i = Math.floor((d.x - d.r) / CELL_SIZE); i <= Math.floor((d.x + d.r) / CELL_SIZE); i++)
      for (let j = Math.floor((d.z - d.r) / CELL_SIZE); j <= Math.floor((d.z + d.r) / CELL_SIZE); j++) {
        const k = `${i},${j}`;
        (grid.get(k) ?? grid.set(k, []).get(k)!).push(d);
      }
  };
  for (const it of items) {
    const a = size(it.asset);
    // A fence is a thin line: only its half length counts, not a disc round it.
    put({ x: it.x, z: it.z, r: 0.5 * it.scale * (it.asset === "fence" ? a.width : Math.max(a.width, a.depth)) });
  }
  for (const e of extra) put(e);
  return (x, z, r) => (grid.get(`${Math.floor(x / CELL_SIZE)},${Math.floor(z / CELL_SIZE)}`) ?? []).some((d) => (x - d.x) ** 2 + (z - d.z) ** 2 < (d.r + r) ** 2);
}
