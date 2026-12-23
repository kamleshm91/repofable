import { hash32 } from "@/lib/layout/random";
import type { LayoutModel, LotLayout, RoadSegment } from "@/types";
import { planJunctions, signalPoles, type TownJunction } from "./junctionPlan";
import { isClosed, streetIndex, townStreets } from "./streetNetwork";
import { planTurningCircles } from "./turningCircles";

/**
 * Addresses (D-097): every street gets a name and every house a number, from the repo alone. A street is named after the folder whose block
 * it runs along; its width says what kind of street it is (avenue, street, lane); a dead end with a turning circle is a close. Houses are
 * numbered from the end of their street nearest the square, odd on the left and even on the right, as in a real town.
 */

/** Suffixes by kind of street, widest first. A folder's sides take different ones, so the four streets round one block are told apart. */
const SUFFIX = {
  main: ["Avenue", "Road", "Parade", "Boulevard"],
  street: ["Street", "Way", "Row", "Walk"],
  lane: ["Lane", "Grove", "Terrace", "Hill"],
  narrow: ["Mews", "Alley", "Passage", "Court"],
} as const;
const SIDES = ["north", "east", "south", "west"] as const;
/** Streets of the top folder (the repo itself), if it has any. */
const ROOT_NAMES = ["High Street", "Market Street", "Church Street", "Mill Road"] as const;
/** Words a name keeps: a long folder name is shortened, not squeezed into an unreadable board. */
const MAX_WORDS = 3;
const MAX_CHARS = 20;

/** A folder name as a place name: punctuation dropped, words split at separators, camelCase and digits, then Title Case. */
export function placeName(label: string): string {
  const words = label
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2")
    .replace(/(\p{L})(\p{N})/gu, "$1 $2")
    .replace(/(\p{N})(\p{L})/gu, "$1 $2")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length <= 3 && w === w.toUpperCase() && /\p{L}/u.test(w) ? w : w[0].toUpperCase() + w.slice(1).toLowerCase()));
  const kept: string[] = [];
  for (const w of words) {
    if (kept.length >= MAX_WORDS || (kept.length > 0 && [...kept, w].join(" ").length > MAX_CHARS)) break;
    kept.push(w);
  }
  return kept.join(" ");
}

const kindOf = (width: number): keyof typeof SUFFIX => (width >= 14 ? "main" : width >= 10 ? "street" : width >= 8 ? "lane" : "narrow");

/**
 * The folder a street belongs to and its side, from its id (`<folderId>#street-<side>`, or a court's `<folderId>#lane-<n>` and
 * `<folderId>#cross-<band>-<n>`, D-102: a lane takes its turn of the suffixes by its number); the ring road and odd ids belong to none.
 */
function ownerOf(id: string): { folderId: string; side: number } | null {
  const lane = /#(lane|cross)-(\d+)(?:-(\d+))?$/.exec(id);
  if (lane) return { folderId: id.slice(0, lane.index), side: Number(lane[2]) + Number(lane[3] ?? 0) + (lane[1] === "cross" ? 1 : 0) };
  const k = id.indexOf("#street-");
  if (k < 0) return null;
  const side = SIDES.indexOf(id.slice(k + 8) as (typeof SIDES)[number]);
  return { folderId: id.slice(0, k), side: Math.max(0, side) };
}

const nameCache = new WeakMap<object, Map<string, string>>();

/** Street id → name, for every street of the town (joined streets and the ring road included). Names are unique within the town. */
export function streetNames(layout: Pick<LayoutModel, "roads" | "districts" | "bounds" | "lots" | "landmarks">): Map<string, string> {
  const hit = nameCache.get(layout.roads);
  if (hit) return hit;
  const streets = townStreets(layout).filter((r) => r.kind === "street");
  const byFolder = new Map(layout.districts.map((d) => [d.folderId, d] as const));
  // A folder's parent: the district whose id is the longest proper prefix ending at a slash.
  const parentOf = (folderId: string) => {
    const trimmed = folderId.replace(/\/$/, "");
    const cut = trimmed.lastIndexOf("/");
    const colon = trimmed.lastIndexOf(":");
    const pid = cut > colon ? trimmed.slice(0, cut + 1) : trimmed.slice(0, colon + 1) + "/";
    return byFolder.get(pid);
  };
  const deadEnds = new Set(planTurningCircles(layout).map((c) => c.roadId));
  const out = new Map<string, string>();
  const used = new Set<string>();
  const claim = (id: string, name: string) => {
    out.set(id, name);
    used.add(name.toLowerCase());
  };
  // Deterministic order: wider streets first (they keep the plain names), then by id.
  const order = [...streets].sort((a, b) => b.width - a.width || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let rootUsed = 0;
  for (const r of order) {
    if (r.id === "ring-road") {
      claim(r.id, "Ring Road");
      continue;
    }
    const own = ownerOf(r.id);
    const d = own ? byFolder.get(own.folderId) : undefined;
    if (!own || !d || d.level === 0) {
      const name = rootUsed < ROOT_NAMES.length ? ROOT_NAMES[rootUsed++] : `High Street ${++rootUsed - ROOT_NAMES.length}`;
      claim(r.id, name);
      continue;
    }
    const suffixes = deadEnds.has(r.id) ? ["Close", "End", ...SUFFIX[kindOf(r.width)]] : SUFFIX[kindOf(r.width)];
    const base = placeName(d.label) || "Folder";
    // Plain name with this side's suffix, then any other suffix, then the parent folder's name in front, then the grandparent's, ...
    const candidates: string[] = [];
    const turn = (k: number) => suffixes[(own.side + k) % suffixes.length];
    let prefix = base;
    let up = parentOf(d.folderId);
    for (let depth = 0; depth < 4; depth++) {
      for (let k = 0; k < suffixes.length; k++) candidates.push(`${prefix} ${turn(k)}`);
      if (!up || up.level === 0) break;
      prefix = `${placeName(up.label).split(" ")[0]} ${prefix}`;
      up = parentOf(up.folderId);
    }
    const free = candidates.find((c) => !used.has(c.toLowerCase()));
    if (free) {
      claim(r.id, free);
      continue;
    }
    // Still taken (many folders of the same name under parents of the same name): Upper, Lower, Old, New, then a number.
    const extra = ["Upper", "Lower", "Old", "New", "Little", "Great"].map((w) => `${w} ${base} ${turn(0)}`).find((c) => !used.has(c.toLowerCase()));
    let n = 2;
    while (!extra && used.has(`${base} ${turn(0)} ${n}`.toLowerCase())) n++;
    claim(r.id, extra ?? `${base} ${turn(0)} ${n}`);
  }
  nameCache.set(layout.roads, out);
  return out;
}

export interface Address {
  fileId: string;
  roadId: string;
  street: string;
  number: number;
}

/** Where along a polyline a point projects: arc length, the projected point, and the tangent there. */
function project(points: ReadonlyArray<{ x: number; z: number }>, x: number, z: number) {
  let best = { s: 0, d: Infinity, tx: 1, tz: 0, px: points[0].x, pz: points[0].z };
  let run = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len = Math.hypot(ex, ez);
    if (len < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (len * len)));
    const px = a.x + ex * t;
    const pz = a.z + ez * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { s: run + t * len, d, tx: ex / len, tz: ez / len, px, pz };
    run += len;
  }
  return { ...best, length: run };
}

/** How far from its street a front door may be and still take the street's name (an inner plot's door can be far back). */
const ADDRESS_REACH = 160;

/** The point a house faces the street from: just in front of its front wall, on the lot's own axis. */
function frontOf(lot: LotLayout): { x: number; z: number } {
  return { x: lot.x + Math.sin(lot.rotationY) * (lot.length / 2), z: lot.z + Math.cos(lot.rotationY) * (lot.length / 2) };
}

const addressCache = new WeakMap<object, Map<string, Address>>();

/** fileId → address. Each house takes the street its front faces (the nearest to its front), numbered along that street from the square's end. */
export function planAddresses(layout: Pick<LayoutModel, "roads" | "districts" | "bounds" | "lots" | "landmarks">): Map<string, Address> {
  const hit = addressCache.get(layout.lots);
  if (hit) return hit;
  const names = streetNames(layout);
  const streets = townStreets(layout).filter((r) => r.kind === "street" && names.has(r.id));
  const near = streetIndex(streets);
  const sq = layout.landmarks.find((l) => l.kind === "square") ?? { x: 0, z: 0 };
  const byRoad = new Map<string, Array<{ fileId: string; s: number; left: boolean }>>();
  for (const lot of layout.lots) {
    const f = frontOf(lot);
    // Ahead of the front first (the street a door faces), then anywhere near.
    let best: { r: RoadSegment; p: ReturnType<typeof project>; score: number } | null = null;
    for (let reach = 20; reach <= ADDRESS_REACH && !best; reach *= 2) {
      for (const r of near(f.x, f.z, Math.min(reach, ADDRESS_REACH))) {
        const p = project(r.points, f.x, f.z);
        if (p.d > ADDRESS_REACH) continue;
        // A street behind the house counts double: the door is on the front.
        const ahead = (p.px - f.x) * Math.sin(lot.rotationY) + (p.pz - f.z) * Math.cos(lot.rotationY) >= -1;
        const score = p.d * (ahead ? 1 : 2);
        if (!best || score < best.score || (score === best.score && r.id < best.r.id)) best = { r, p, score };
      }
    }
    if (!best) continue;
    const { r, p } = best;
    // Numbered from the end nearest the square; a ring runs from its first point.
    const pts = r.points;
    const reversed = !isClosed(pts) && Math.hypot(pts[pts.length - 1].x - sq.x, pts[pts.length - 1].z - sq.z) < Math.hypot(pts[0].x - sq.x, pts[0].z - sq.z);
    const s = reversed ? p.length - p.s : p.s;
    const tx = reversed ? -p.tx : p.tx;
    const tz = reversed ? -p.tz : p.tz;
    // Left of the direction of numbering: a walker heading (tx, tz) has (-tz, tx) on the right, so (tz, -tx) on the left.
    const left = (f.x - p.px) * tz - (f.z - p.pz) * tx > 0;
    (byRoad.get(r.id) ?? byRoad.set(r.id, []).get(r.id)!).push({ fileId: lot.fileId, s, left });
  }
  const out = new Map<string, Address>();
  for (const [roadId, houses] of byRoad) {
    const street = names.get(roadId)!;
    for (const left of [true, false]) {
      const side = houses.filter((h) => h.left === left).sort((a, b) => a.s - b.s || (a.fileId < b.fileId ? -1 : 1));
      side.forEach((h, i) => out.set(h.fileId, { fileId: h.fileId, roadId, street, number: left ? 2 * i + 1 : 2 * i + 2 }));
    }
  }
  addressCache.set(layout.lots, out);
  return out;
}

export interface NameBoard {
  id: string;
  /** Foot of the post. */
  x: number;
  z: number;
  /** One plate per street at the corner, each lying along its street, highest first. */
  plates: Array<{ name: string; rotationY: number }>;
}

/** Height and size of the post and its plates, in units of the player's scale. */
export const BOARD = { post: 1.25, plateW: 0.95, plateH: 0.17, gap: 0.2, radius: 0.035 } as const;

const boardCache = new WeakMap<object, NameBoard[]>();

/**
 * One name post at a corner of every junction, carrying the names of the two streets that meet there (one plate for a street that runs
 * straight through). The corner is the first, in a seeded order, whose foot is clear of every street (footpaths included), every house,
 * the traffic-light poles and anything else `taken` reports.
 */
export function planNameBoards(
  layout: Pick<LayoutModel, "roads" | "districts" | "bounds" | "lots" | "landmarks">,
  scale: number,
  taken?: (x: number, z: number, r: number) => boolean,
): NameBoard[] {
  // Cached only for the plain plan: a caller's own keep-out makes its own.
  const hit = taken ? undefined : boardCache.get(layout.lots);
  if (hit) return hit;
  const names = streetNames(layout);
  const streets = townStreets(layout).filter((r) => r.kind === "street");
  const near = streetIndex(streets);
  const widest = Math.max(0, ...streets.map((r) => r.width));
  const junctions = planJunctions(layout);
  const poles = signalPoles(junctions);
  const lots = lotGrid(layout.lots);
  const out: NameBoard[] = [];
  for (const j of junctions) {
    const b = boardAt(j, scale, names, near, widest, poles, lots, taken ?? (() => false));
    if (b) out.push(b);
  }
  if (!taken) boardCache.set(layout.lots, out);
  return out;
}

function boardAt(
  j: TownJunction,
  scale: number,
  names: Map<string, string>,
  near: ReturnType<typeof streetIndex>,
  widest: number,
  poles: ReadonlyArray<{ x: number; z: number }>,
  lots: (x: number, z: number, pad: number) => boolean,
  taken: (x: number, z: number, r: number) => boolean,
): NameBoard | null {
  const arms = [...j.arms].sort((p, q) => Math.atan2(p.ux, p.uz) - Math.atan2(q.ux, q.uz));
  if (arms.length < 2) return null;
  const seed = hash32(`${j.id}#names`);
  const corners = arms.map((a, i) => [a, arms[(i + 1) % arms.length]] as const);
  const start = seed % corners.length;
  const clear = 0.5 * scale;
  for (let k = 0; k < corners.length; k++) {
    const [a, b] = corners[(start + k) % corners.length];
    // The corner is the angle swept from arm a round to arm b (arms are in angle order); a wedge too thin or wider than a straight line
    // has no kerb corner to stand on.
    const ta = Math.atan2(a.ux, a.uz);
    const span = (((Math.atan2(b.ux, b.uz) - ta) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    if (span < 0.6 || span > 2.6) continue;
    const bx = Math.sin(ta + span / 2);
    const bz = Math.cos(ta + span / 2);
    // Just past the footpath of both streets.
    const dist = (Math.max(a.width, b.width) / 2 + clear * 1.4) / Math.sin(span / 2);
    const x = j.x + bx * dist;
    const z = j.z + bz * dist;
    const onStreet = near(x, z, widest / 2 + clear).some((r) => r.points.some((p, i) => i > 0 && segDist(x, z, r.points[i - 1], p) < r.width / 2 + clear));
    if (onStreet || lots(x, z, clear) || poles.some((p) => Math.hypot(p.x - x, p.z - z) < 1.2 * scale) || taken(x, z, clear)) continue;
    const plates: NameBoard["plates"] = [];
    for (const arm of [a, b]) {
      const name = names.get(arm.roadId);
      if (!name || plates.some((p) => p.name === name)) continue;
      // The plate lies along its street: local +x along the arm (rotation about +y by r maps +x to (cos r, -sin r)).
      plates.push({ name, rotationY: Math.atan2(-arm.uz, arm.ux) });
    }
    if (plates.length === 0) continue;
    return { id: `${j.id}#names`, x, z, plates };
  }
  return null;
}

function segDist(x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }): number {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(a.x + ex * t - x, a.z + ez * t - z);
}

/** Is (x, z) inside some house's lot grown by `pad`? Lots bucketed in a grid. */
function lotGrid(lots: readonly LotLayout[]): (x: number, z: number, pad: number) => boolean {
  const CELL = 24;
  const key = (i: number, j: number) => i * 73856093 + j * 19349663;
  const grid = new Map<number, LotLayout[]>();
  for (const l of lots) {
    const r = (l.width + l.length) / 2 + 2;
    for (let i = Math.floor((l.x - r) / CELL); i <= Math.floor((l.x + r) / CELL); i++)
      for (let j = Math.floor((l.z - r) / CELL); j <= Math.floor((l.z + r) / CELL); j++) (grid.get(key(i, j)) ?? grid.set(key(i, j), []).get(key(i, j))!).push(l);
  }
  return (x, z, pad) =>
    (grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []).some((l) => {
      const dx = x - l.x;
      const dz = z - l.z;
      const c = Math.cos(l.rotationY);
      const s = Math.sin(l.rotationY);
      return Math.abs(dx * c - dz * s) < l.width / 2 + pad && Math.abs(dx * s + dz * c) < l.length / 2 + pad;
    });
}
