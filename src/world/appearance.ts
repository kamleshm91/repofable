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
  /** A small gabled window on the front slope of a gable roof. */
  dormer: boolean;
  /** A second gable crossing the main one, the classic cottage silhouette. */
  crossGable: boolean;
  /** A gabled porch over the front door. */
  porch: boolean;
}

/** Roof the town draws for a layout roof style: "flat" would be an open box seen from above, so it becomes a gable (a hip for libraries). */
export function drawnRoof(style: RoofShape, archetype: Archetype): RoofShape {
  if (style !== "flat") return style;
  return archetype === "library" ? "hip" : "gable";
}

/** Roof height as a share of the shorter footprint side, by archetype: chunky gables, barns lowest and cabins steepest. */
const PITCH: Record<Archetype, number> = {
  cottage: 0.7,
  townhouse: 0.6,
  tower: 1.1,
  barn: 0.5,
  hall: 0.5,
  workshop: 0.55,
  library: 0.5,
  shop: 0.55,
  cabin: 0.8,
};

const HOUSES: ReadonlySet<Archetype> = new Set(["cottage", "townhouse", "workshop", "shop", "cabin", "barn"]);

const CHIMNEY_ALWAYS: ReadonlySet<Archetype> = new Set(["cottage", "cabin", "workshop"]);

const unit = (seed: string) => (hash32(seed) % 10_000) / 10_000;

export function wallColorFor(entry: Pick<TownEntry, "kind" | "language" | "ext">, id: string): string {
  const { wallPastels, plaster } = PALETTE;
  if (entry.kind === "collection") return wallPastels[1]; // collections are rose, apart from every language
  // Docs lean toward cool blue-white, as art-direction says, whatever their language field is.
  if (["md", "mdx", "rst", "txt"].includes(entry.ext)) return wallPastels[2];
  // A quarter of the houses take a warm pastel, so streets are not all one cream.
  if (unit(`${id}#wallpick`) < 0.25) return [wallPastels[0], wallPastels[1], wallPastels[3], wallPastels[4]][hash32(`${id}#pastel`) % 4];
  return plaster[hash32(`${id}#wall`) % plaster.length];
}

/** The cheerful roof colors of the reference: red, blue, orange, yellow. */
const CHEERFUL = [0, 1, 2, 6] as const;

/** Roof color: the language's tone for just over half the files, so a district's mix still reads; the rest take a cheerful red, blue, orange or yellow. */
export function roofColorFor(entry: Pick<TownEntry, "kind" | "language">, id: string): string {
  const tones = PALETTE.roofTones;
  if (entry.kind === "collection") return tones[2];
  const base = LANGUAGE_ROOF[entry.language ?? "other"] ?? 0;
  return unit(`${id}#roof`) < 0.55 ? tones[base] : tones[CHEERFUL[hash32(`${id}#tone`) % CHEERFUL.length]];
}

export function appearanceOf(entry: Pick<TownEntry, "kind" | "language" | "ext">, lot: LotLayout): Appearance {
  const { archetype, roofStyle } = lot.style;
  const id = lot.fileId;
  const roof = roofColorFor(entry, id);
  const accentIndex = Math.floor(unit(`${id}#accent`) * PALETTE.roofTones.length);
  const side = Math.min(lot.width, lot.length);

  const roofShape = drawnRoof(roofStyle, archetype);
  // Each house's roof is a little taller or squatter than its neighbours' (seeded by the file id).
  const jitter = 0.85 + unit(`${id}#pitch`) * 0.45;
  let roofHeight = Math.max(2, side * PITCH[archetype] * 1.2 * jitter);
  if (roofShape === "dome") roofHeight = Math.max(1.5, side * 0.45);
  if (roofShape === "cone") roofHeight = Math.max(roofHeight, side * 0.9);

  const sloped = roofShape === "gable" || roofShape === "hip";
  const house = HOUSES.has(archetype);
  const gable = roofShape === "gable" && house;
  return {
    wall: wallColorFor(entry, id),
    roof,
    accent: PALETTE.roofTones[accentIndex],
    roofShape,
    roofHeight,
    dormer: gable && side >= 7 && unit(`${id}#dormer`) < 0.4,
    crossGable: gable && side >= 8 && unit(`${id}#cross`) < 0.3,
    porch: house && archetype !== "barn" && side >= 6 && unit(`${id}#porch`) < 0.45,
    chimney: roofShape !== "dome" && roofShape !== "cone" && (CHIMNEY_ALWAYS.has(archetype) || (sloped && unit(`${id}#chimney`) < 0.3)),
    awning: archetype === "shop",
    castle: archetype === "hall",
  };
}
