import type { Archetype, BuildingStyle, FileNode, FolderNode, Language, RoofStyle } from "@/types";
import { hslToHex } from "./color";
import { clamp, hash32, mulberry32, pick } from "./random";

export const FLOOR_HEIGHT = 3;

// Every function below is a pure mapping from real data (plus a seed) to a visual property.

/** Footprint side length in world units: sqrt scale on file size, clamped so tiny and huge files stay legible. */
export function footprintSide(bytes: number): number {
  return clamp(4.5 + 1.1 * Math.sqrt(bytes / 1024), 4.5, 22);
}

/** Used until symbols are known (docs/data-model.md: floors from symbol info if known, else size). */
export function floorsFromBytes(bytes: number): number {
  return clamp(1 + Math.floor(Math.log2(1 + bytes / 256) / 2), 1, 8);
}

export function floorsFromSymbols(symbolCount: number): number {
  return clamp(1 + Math.floor(Math.sqrt(symbolCount)), 1, 10);
}

const DOC_EXTENSIONS = new Set(["md", "mdx", "txt", "rst"]);
const CONFIG_EXTENSIONS = new Set(["json", "yml", "yaml", "toml", "ini", "cfg"]);

const BASE_HUE: Record<Language, number> = {
  javascript: 48,
  typescript: 210,
  tsx: 190,
  python: 125,
  other: 20,
};

const ROOFS: Record<Archetype, readonly RoofStyle[]> = {
  cottage: ["gable", "hip"],
  townhouse: ["gable", "flat"],
  tower: ["cone", "dome", "hip"],
  barn: ["gable"],
  hall: ["hip", "dome"],
  workshop: ["gable", "flat"],
  library: ["flat", "hip"],
  shop: ["gable", "hip"],
  cabin: ["gable", "hip"],
};

export interface BuildingPlan {
  /** Footprint side in world units before the aspect ratio is applied. */
  side: number;
  /** Width over length, in [0.8, 1.25]. */
  aspect: number;
  style: BuildingStyle;
}

function archetypeFor(language: Language, ext: string, floors: number, isEntry: boolean, isCollection: boolean): Archetype {
  if (isEntry) return "hall";
  if (isCollection) return "library";
  if (floors >= 7) return "tower";
  switch (language) {
    case "tsx":
      return "shop";
    case "typescript":
      return "townhouse";
    case "javascript":
      return "cottage";
    case "python":
      return "workshop";
    default:
      if (DOC_EXTENSIONS.has(ext)) return "library";
      if (CONFIG_EXTENSIONS.has(ext)) return "cabin";
      return "barn";
  }
}

/** Plans one building from a file, or from a synthetic collection folder standing in for many files. */
export function planBuilding(node: FileNode | FolderNode, isEntry: boolean): BuildingPlan {
  const isCollection = node.kind === "folder";
  const bytes = isCollection ? node.stats.totalBytes : node.bytes;
  const language: Language = isCollection ? "other" : node.language;
  const ext = isCollection ? "" : node.ext;

  let floors: number;
  if (isCollection) floors = clamp(1 + Math.floor(Math.log2(Math.max(1, node.stats.fileCount))), 1, 8);
  else if (node.symbolCount !== undefined) floors = floorsFromSymbols(node.symbolCount);
  else floors = floorsFromBytes(bytes);
  if (isEntry) floors = Math.max(floors, 2); // the town hall should stand out

  // Draw order is fixed: adding a draw at the end never changes earlier results.
  const seed = hash32(node.id);
  const rng = mulberry32(seed);
  const aspect = 0.8 + rng() * 0.45;
  const archetype = archetypeFor(language, ext, floors, isEntry, isCollection);
  const roofStyle = pick(rng, ROOFS[archetype]);

  // Placeholder palette until Phase 8: hue from language, small seeded variation.
  const hue = isCollection ? 340 : BASE_HUE[language] + (DOC_EXTENSIONS.has(ext) ? 10 : CONFIG_EXTENSIONS.has(ext) ? 255 : 0);
  const jitter = (rng() - 0.5) * 24;
  const wallColor = hslToHex(hue + jitter, 0.42 + rng() * 0.12, 0.64 + rng() * 0.1);
  const roofColor = hslToHex(hue + 25 + jitter, 0.45, 0.34 + rng() * 0.08);
  const accentColor = hslToHex(hue + 180, 0.55, 0.5);

  const side = footprintSide(bytes) * (isEntry ? 1.2 : 1);
  return { side, aspect, style: { archetype, roofStyle, wallColor, roofColor, accentColor, floors, seed } };
}
