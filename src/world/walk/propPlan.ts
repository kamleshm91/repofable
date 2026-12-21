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
