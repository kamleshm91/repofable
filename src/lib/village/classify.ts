import { BUILDING_CLASSES, HUMAN, type BuildingClass } from "../scale/bible";
import { hash32, mulberry32, round3 } from "../layout/random";
import type { FileNode, FolderNode } from "@/types";

export interface BuildingSpec {
  cls: BuildingClass;
  w: number;
  l: number;
  height: number;
  storeys: number;
  seed: number;
}

/** Upper byte bound of each size class. File size and symbols pick a CLASS; they never scale a building. */
const SIZE_STEPS: Array<[BuildingClass, number]> = [
  ["hut", 1_500],
  ["cottage", 6_000],
  ["townhouse", 20_000],
  ["hall", 60_000],
  ["manor", 200_000],
];
const CONFIG = new Set(["json", "yml", "yaml", "toml", "ini", "cfg", "lock", "env"]);
const DOCS = new Set(["md", "mdx", "txt", "rst"]);
const SYMBOL_WEIGHT = 300; // a symbol is worth about this many bytes when the parser has counted them

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The effective weight of a file for classification: bytes, or symbols when known and larger. */
export function fileWeight(node: FileNode | FolderNode): number {
  if (node.kind === "folder") return node.stats.totalBytes;
  return Math.max(node.bytes, (node.symbolCount ?? 0) * SYMBOL_WEIGHT);
}

export function classifyFile(node: FileNode | FolderNode, isEntry: boolean): BuildingSpec {
  const seed = hash32(node.id);
  const rng = mulberry32(seed);
  const weight = fileWeight(node);
  const ext = node.kind === "file" ? node.ext : "";

  let cls: BuildingClass = "hut";
  if (isEntry) cls = "town_hall";
  else if (node.kind === "folder") cls = "hall"; // a collection of many files: a warehouse-sized hall
  else if (node.kind === "file" && weight >= 200_000) cls = "tower";
  else {
    for (const [name, upTo] of SIZE_STEPS) {
      cls = name;
      if (weight < upTo) break;
    }
    // Data and config become farm buildings once they are big enough to matter, docs become halls.
    if (CONFIG.has(ext) && cls !== "hut" && cls !== "cottage") cls = "barn";
    else if (DOCS.has(ext) && (cls === "townhouse" || cls === "hall")) cls = "hall";
    else if (node.kind === "file" && node.language === "other" && !DOCS.has(ext) && !CONFIG.has(ext) && weight >= 6_000) cls = "barn";
  }

  const spec = BUILDING_CLASSES[cls];
  // Position inside the class by log-weight; plus a seeded wobble. Draw order is fixed.
  const tw = rng();
  const tl = rng();
  const th = rng();
  const ts = rng();
  const pos = Math.min(1, Math.max(0, Math.log2(1 + weight / 400) / 9));
  const mix = (t: number) => Math.min(1, Math.max(0, 0.55 * pos + 0.45 * t));
  const w = round3(lerp(spec.width.min, spec.width.max, mix(tw)));
  const l = round3(lerp(spec.length.min, spec.length.max, mix(tl)));
  const storeys = Math.round(lerp(spec.storeys.min, spec.storeys.max, ts));
  // Wall height from storeys, a roof on top, always inside the class's height range.
  const roof = 0.28 * Math.min(w, l) + 0.6;
  const raw = storeys * HUMAN.storey + roof + th * 1.2;
  const height = round3(Math.min(spec.height.max, Math.max(spec.height.min, raw)));
  return { cls, w, l, height, storeys, seed };
}
