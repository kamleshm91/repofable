import { hash32 } from "@/lib/layout";
import type { Archetype, LotLayout, RoofStyle } from "@/types";
import { LANGUAGE_ROOF, PALETTE } from "./palette";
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
  castle: boolean;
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

const CHIMNEY_ALWAYS: ReadonlySet<Archetype> = new Set(["cottage", "cabin", "workshop"]);
const FLAT_PARAPET = 0.6;

const unit = (seed: string) => (hash32(seed) % 10_000) / 10_000;

export function wallColorFor(entry: Pick<TownEntry, "kind" | "language" | "ext">, id: string): string {
  const { wallPastels, plaster } = PALETTE;
  if (entry.kind === "collection") return wallPastels[1]; // collections are rose, apart from every language
  // Docs lean toward cool blue-white, as art-direction says, whatever their language field is.
  if (["md", "mdx", "rst", "txt"].includes(entry.ext)) return wallPastels[2];
  return plaster[hash32(`${id}#wall`) % plaster.length];
}

/** Roof color: the language's tone, with a fifth of the files taking the next tone for variety that still reads as one group. */
export function roofColorFor(entry: Pick<TownEntry, "kind" | "language">, id: string): string {
  const tones = PALETTE.roofTones;
  if (entry.kind === "collection") return tones[2];
  const base = LANGUAGE_ROOF[entry.language ?? "other"] ?? 0;
  return unit(`${id}#roof`) < 0.2 ? tones[(base + 1) % tones.length] : tones[base];
}

export function appearanceOf(entry: Pick<TownEntry, "kind" | "language" | "ext">, lot: LotLayout): Appearance {
  const { archetype, roofStyle } = lot.style;
  const id = lot.fileId;
  const roof = roofColorFor(entry, id);
  const accentIndex = Math.floor(unit(`${id}#accent`) * PALETTE.roofTones.length);
  const side = Math.min(lot.width, lot.length);

  let roofHeight = Math.max(1.8, side * PITCH[archetype] * 1.35);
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
    castle: archetype === "hall",
  };
}
