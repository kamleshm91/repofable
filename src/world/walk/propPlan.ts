import { hash32 } from "@/lib/layout/random";
import type { LayoutModel } from "@/types";
import { PROP_ASSETS } from "../assets";
import { plazaRadius, type DecorItem } from "../decor";
import { isOnIsland, type IslandPlan } from "../island";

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

/**
 * Extra street furniture the old plan never had, placed from the layout alone: benches round the square, crates by shops,
 * haystacks and carts by barns. Each sits just in front of its lot, to one side of the door, so it never blocks the way in.
 */
export function planExtras(layout: Pick<LayoutModel, "lots" | "landmarks">, scale: number): PropItem[] {
  const out: PropItem[] = [];
  const square = layout.landmarks.find((l) => l.kind === "square");
  if (square) {
    const r = plazaRadius(layout) * 0.62;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const x = square.x + Math.cos(a) * r;
      const z = square.z + Math.sin(a) * r;
      out.push({ asset: "bench", x, z, rotationY: Math.atan2(square.x - x, square.z - z) + Math.PI, scale, wall: WHITE, roof: WHITE, accent: WHITE });
    }
  }
  for (const lot of layout.lots) {
    const arche = lot.style.archetype;
    if (arche !== "shop" && arche !== "barn" && arche !== "workshop") continue;
    const h = hash32(lot.fileId + "#extra");
    if (h % 3 !== 0) continue;
    const fx = Math.sin(lot.rotationY);
    const fz = Math.cos(lot.rotationY);
    const side = h % 2 === 0 ? 1 : -1;
    const x = lot.x + fx * (lot.length / 2 + 1.6 * scale) + fz * side * lot.width * 0.32;
    const z = lot.z + fz * (lot.length / 2 + 1.6 * scale) - fx * side * lot.width * 0.32;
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

/**
 * Furniture along the streets, so a road reads as part of an old town: lamp posts on alternating sides at an even spacing, with benches, flower
 * beds and crates between them. Stations are walked along each street's own polyline, offset to the verge, and any spot inside a lot is skipped.
 * `max` caps the total (the quality tier's decor budget).
 */
export function planStreetside(layout: Pick<LayoutModel, "roads" | "lots">, scale: number, max: number): PropItem[] {
  const out: PropItem[] = [];
  if (max <= 0) return out;
  const spacing = 9 * scale;
  const roads = layout.roads.filter((r) => r.kind !== "bridge");
  for (const road of roads) {
    let carried = (hash32(road.id + "#start") % 1000) / 1000 * spacing;
    let n = 0;
    for (let i = 0; i + 1 < road.points.length; i++) {
      const a = road.points[i];
      const b = road.points[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 1e-6) continue;
      const dx = (b.x - a.x) / len;
      const dz = (b.z - a.z) / len;
      for (let d = carried; d < len; d += spacing) {
        const cx = a.x + dx * d;
        const cz = a.z + dz * d;
        const seed = `${road.id}:${n}`;
        const h = hash32(seed);
        // Lamps alternate sides; the other things go on the opposite verge, so the two never crowd each other.
        const side = n % 2 === 0 ? 1 : -1;
        const verge = road.width * 0.5 + 1.1 * scale;
        const kinds: Array<[string, number, number, number]> = [["lamp", 1, side, 1]];
        const extra = h % 5;
        if (extra === 0) kinds.push(["bench", 0.95, -side, 1.2]);
        else if (extra === 1) kinds.push(["flowers-a", 1.4, -side, 1.1]);
        else if (extra === 2 && n % 3 === 0) kinds.push(["crates", 1, -side, 1.3]);
        for (const [asset, k, sd, off] of kinds) {
          const x = cx + -dz * sd * verge * off;
          const z = cz + dx * sd * verge * off;
          if (layout.lots.some((l) => insideLot(l, x, z, 0.4 * scale))) continue;
          // Faces the street: the model's front is +Z.
          const rotationY = Math.atan2(cx - x, cz - z);
          out.push({ asset, x, z, rotationY, scale: scale * k, wall: WHITE, roof: WHITE, accent: asset === "flowers-a" ? ACCENTS[h % ACCENTS.length] : WHITE });
        }
        n++;
        if (out.length >= max) return out.slice(0, max);
      }
      carried = (carried + Math.ceil((len - carried) / spacing) * spacing) - len;
    }
  }
  return out;
}

/** Half sizes of what blocks the courier, per street-side asset (before the item's scale). Flowers are walk-through. */
export const STREETSIDE_BLOCK: Record<string, { hw: number; hd: number }> = { lamp: { hw: 0.1, hd: 0.1 }, bench: { hw: 0.45, hd: 0.2 }, crates: { hw: 0.3, hd: 0.3 } };

export const SIGNPOST_BLOCK = 0.3;
const MAX_SIGNPOSTS = 40;

/**
 * One signpost per top-level district, planted at the verge of the street nearest the district's centre and turned to face the street.
 * It tries both sides of the road and keeps the first one clear of every lot, so it never sits inside a house. The accent colour follows the district tint.
 */
export function planSignposts(layout: Pick<LayoutModel, "districts" | "lots" | "roads">, scale: number): PropItem[] {
  const out: PropItem[] = [];
  const sign = size("signpost");
  const districts = layout.districts.filter((d) => d.level === 1).slice(0, MAX_SIGNPOSTS);
  for (const d of districts) {
    const near = nearestRoadPointWithDir(layout.roads, d.x, d.z);
    if (!near) continue;
    const offset = near.halfWidth + 1.5 * scale;
    const first = hash32(d.folderId + "#sign") % 2 === 0 ? 1 : -1;
    for (const side of [first, -first]) {
      const x = near.x + -near.dz * side * offset;
      const z = near.z + near.dx * side * offset;
      if (layout.lots.some((l) => insideLot(l, x, z, 0.5 * scale))) continue;
      // The board faces the street: model front is +Z, so aim it back at the road point.
      const rotationY = Math.atan2(near.x - x, near.z - z);
      const accent = ACCENTS[d.tint % ACCENTS.length];
      out.push({ asset: "signpost", x, z, rotationY, scale: scale * 0.9 / sign.height * 1.1, wall: WHITE, roof: WHITE, accent });
      break;
    }
  }
  return out;
}

function nearestRoadPointWithDir(roads: LayoutModel["roads"], x: number, z: number) {
  let best: { x: number; z: number; dx: number; dz: number; halfWidth: number } | null = null;
  let bd = Infinity;
  for (const r of roads) {
    if (r.kind === "bridge") continue;
    for (let i = 0; i + 1 < r.points.length; i++) {
      const a = r.points[i];
      const b = r.points[i + 1];
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const len = Math.hypot(ex, ez) || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (len * len)));
      const px = a.x + ex * t;
      const pz = a.z + ez * t;
      const dist = Math.hypot(px - x, pz - z);
      if (dist < bd) {
        bd = dist;
        best = { x: px, z: pz, dx: ex / len, dz: ez / len, halfWidth: r.width / 2 };
      }
    }
  }
  return best;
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
    // The door faces the town centre.
    return { x, z, rotationY: Math.atan2(-x, -z), scale };
  }
  return null;
}
