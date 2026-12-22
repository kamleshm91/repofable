import type { RepoModel, FileNode, FolderNode } from "@/types";
import { hash32 } from "../layout/random";
import type { TownPlan } from "./types";

/*
 * The harbor: one boat per external package the repo imports, sized by how many files use it.
 * Pure and seeded. Boats need parsed imports, so a repo that has not been scanned simply has an empty harbor
 * (we never invent dependencies).
 */

export interface Boat {
  name: string;
  /** Files that import the package. */
  uses: number;
  x: number;
  z: number;
  /** Heading in radians, 0 = bow towards -z (the town). */
  rot: number;
  length: number;
  hue: number;
  sail: boolean;
}

/** "@scope/pkg/deep" and "pkg/deep" both name the package; relative and python dotted specifiers are reduced to their root. */
export function packageName(specifier: string): string {
  if (specifier.startsWith("@")) return specifier.split("/").slice(0, 2).join("/");
  return specifier.split(/[/.]/)[0];
}

function filesOf(node: FolderNode | FileNode, out: FileNode[]): FileNode[] {
  if (node.kind === "folder") for (const c of node.children) filesOf(c, out);
  else out.push(node);
  return out;
}

export function dependencyCounts(repo: RepoModel): Array<{ name: string; uses: number }> {
  const counts = new Map<string, number>();
  for (const f of filesOf(repo.root, [])) {
    const seen = new Set<string>();
    for (const imp of f.imports ?? []) if (imp.external && imp.specifier) seen.add(packageName(imp.specifier));
    for (const n of seen) counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  return [...counts].map(([name, uses]) => ({ name, uses })).sort((a, b) => b.uses - a.uses || (a.name < b.name ? -1 : 1));
}

export const MAX_BOATS = 18;
export const BOAT_SPACING = 11;

/** Slips on both sides of the pier, nearest the shore first; the busiest packages get the biggest boats. */
export function harborBoats(repo: RepoModel, plan: TownPlan): Boat[] {
  const deps = dependencyCounts(repo).slice(0, MAX_BOATS);
  const { pier, shoreZ } = plan.coast;
  const max = deps[0]?.uses ?? 1;
  return deps.map((d, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2);
    const h = hash32(`${plan.seed}:boat:${d.name}`);
    const length = 4 + 5 * Math.sqrt(d.uses / max);
    const x = pier.x + side * (6.5 + length * 0.25);
    const z = Math.max(pier.z0, shoreZ(x) + 8) + row * BOAT_SPACING;
    return { name: d.name, uses: d.uses, x, z, rot: (h % 100) / 100 * 0.14 - 0.07, length, hue: (h >>> 8) % 360, sail: (h >>> 4) % 3 !== 0 };
  });
}

export interface Rock {
  x: number;
  z: number;
  s: number;
  rot: number;
}

/** A curved stone breakwater east of the pier that shelters the slips. */
export function breakwater(plan: TownPlan): Rock[] {
  const { pier, shoreZ } = plan.coast;
  const out: Rock[] = [];
  const x0 = pier.x + 34;
  for (let i = 0; i < 34; i++) {
    const t = i / 33;
    const x = x0 + Math.sin(t * 1.3) * 12;
    const z = shoreZ(x0) - 3 + t * 44;
    const h = hash32(`${plan.seed}:rock:${i}`);
    out.push({ x: x + ((h % 100) / 100 - 0.5) * 1.6, z: z + (((h >>> 7) % 100) / 100 - 0.5) * 1.6, s: 1.3 + ((h >>> 14) % 100) / 100 * 1.1, rot: (h % 628) / 100 });
  }
  return out;
}
