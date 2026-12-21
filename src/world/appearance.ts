import { hash32 } from "@/lib/layout";
import type { Archetype, LotLayout, RoofStyle } from "@/types";
import { LANGUAGE_WALL, PALETTE } from "./palette";
import type { TownEntry } from "./townIndex";

/*
 * How a lot looks. The layout engine owns the lot's size and its archetype and roof shape (D-016);
 * this module only adds colors and extras, using seeds from the file id, so the same file always
 * looks the same and the layout snapshots do not move.
 */

export type RoofShape = RoofStyle;

export interface Appearance {
  wall: string;
  roof: string;
  /** Awning and other small accents. */
  accent: string;
  roofShape: RoofShape;
  /** Roof height in world units. */
  roofHeight: number;
  chimney: boolean;
  awning: boolean;
  clockTower: boolean;
}

/** Roof height as a share of the shorter footprint side, by archetype: barns are low and wide, cabins steep. */
const PITCH: Record<Archetype, number> = {
  cottage: 0.55,
  townhouse: 0.45,
  tower: 1.1,
  barn: 0.35,
  hall: 0.4,
  workshop: 0.3,
  library: 0.35,
  shop: 0.3,
  cabin: 0.6,
};

/** Indexes into `roofTones` each archetype prefers, so neighbors of one kind feel related. */
const ROOF_CHOICES: Record<Archetype, readonly number[]> = {
  cottage: [0, 1, 5],
  townhouse: [2, 4, 1],
  tower: [4, 2],
  barn: [0, 5, 1],
  hall: [2, 1],
  workshop: [3, 2],
  library: [2, 3],
  shop: [5, 0, 4],
  cabin: [3, 1],
};

const CHIMNEY_ALWAYS: ReadonlySet<Archetype> = new Set(["cottage", "cabin", "workshop"]);
const FLAT_PARAPET = 0.6;

const unit = (seed: string) => (hash32(seed) % 10_000) / 10_000;

export function wallColorFor(entry: Pick<TownEntry, "kind" | "language" | "ext">, id: string): string {
  const pastels = PALETTE.wallPastels;
  if (entry.kind === "collection") return pastels[1]; // collections are rose, apart from every language
  const base = LANGUAGE_WALL[entry.language ?? "other"] ?? 0;
  // Docs lean toward cool blue-white, as art-direction says, whatever their language field is.
  if (["md", "mdx", "rst", "txt"].includes(entry.ext)) return pastels[2];
  // A fifth of the files of a language take the neighbouring pastel, for variety that still reads as one group.
  return unit(`${id}#wall`) < 0.2 ? pastels[(base + 1) % pastels.length] : pastels[base];
}

export function appearanceOf(entry: Pick<TownEntry, "kind" | "language" | "ext">, lot: LotLayout): Appearance {
  const { archetype, roofStyle } = lot.style;
  const id = lot.fileId;
  const roofs = ROOF_CHOICES[archetype];
  const roof = PALETTE.roofTones[roofs[Math.floor(unit(`${id}#roof`) * roofs.length)]];
  const accentIndex = Math.floor(unit(`${id}#accent`) * PALETTE.roofTones.length);
  const side = Math.min(lot.width, lot.length);

  let roofHeight = Math.max(1.4, side * PITCH[archetype]);
  if (roofStyle === "flat") roofHeight = FLAT_PARAPET;
  if (roofStyle === "dome") roofHeight = Math.max(1.5, side * 0.45);
  if (roofStyle === "cone") roofHeight = Math.max(roofHeight, side * 0.9);

  const sloped = roofStyle === "gable" || roofStyle === "hip";
  return {
    wall: wallColorFor(entry, id),
    roof,
    accent: PALETTE.roofTones[accentIndex],
    roofShape: roofStyle,
    roofHeight,
    chimney: roofStyle !== "dome" && roofStyle !== "cone" && (CHIMNEY_ALWAYS.has(archetype) || (sloped && unit(`${id}#chimney`) < 0.3)),
    awning: archetype === "shop",
    clockTower: archetype === "hall",
  };
}
