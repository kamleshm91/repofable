import { buildRepoModel } from "@/lib/model/buildRepoModel";
import type { RawTreeEntry } from "@/lib/model/types";
import { hash32, mulberry32 } from "@/lib/layout/random";
import type { FileNode, FolderNode, RepoModel } from "@/types";
import { META, SMALL_TREE } from "./trees";

const DIR_NAMES = ["core", "utils", "components", "api", "models", "views", "services", "config", "hooks", "lib", "tests", "docs", "scripts", "types", "store"];
const FILE_KINDS = [
  { ext: "ts", weight: 8 },
  { ext: "tsx", weight: 4 },
  { ext: "js", weight: 2 },
  { ext: "py", weight: 3 },
  { ext: "md", weight: 1 },
  { ext: "json", weight: 1 },
  { ext: "css", weight: 1 },
];

/**
 * Builds a realistic fake file tree from a seed: nested folders, a heavy-tailed size
 * distribution, mixed languages and a few entry points. (Test data only: the seeded PRNG
 * keeps the fixtures identical on every run.)
 */
export function generateTree(fileCount: number, seed: string): RawTreeEntry[] {
  const rng = mulberry32(hash32(seed));
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
  const dirs: string[] = [""];
  const depthOf = (d: string) => (d === "" ? 0 : d.split("/").length);
  const entries: RawTreeEntry[] = [];
  const used = new Set<string>(); // git trees never contain the same path twice
  const totalWeight = FILE_KINDS.reduce((s, k) => s + k.weight, 0);

  for (let i = 0; i < fileCount; i++) {
    if (rng() < 0.09) {
      const parent = dirs[Math.floor(rng() * dirs.length)];
      if (depthOf(parent) < 5) {
        const name = `${DIR_NAMES[Math.floor(rng() * DIR_NAMES.length)]}${dirs.length}`;
        dirs.push(parent ? `${parent}/${name}` : name);
      }
    }
    // Recent folders are more likely, so a few folders get big, like real repos.
    const dir = dirs[Math.max(0, dirs.length - 1 - Math.floor(Math.abs(gauss()) * dirs.length * 0.5))];
    let r = rng() * totalWeight;
    const kind = FILE_KINDS.find((k) => (r -= k.weight) < 0) ?? FILE_KINDS[0];
    const wantsEntry = rng() < 0.01;
    let name = wantsEntry ? `index.${kind.ext}` : `file${i}.${kind.ext}`;
    if (used.has(`${dir}/${name}`)) name = `file${i}.${kind.ext}`;
    used.add(`${dir}/${name}`);
    entries.push({
      path: dir ? `${dir}/${name}` : name,
      type: "blob",
      mode: "100644",
      size: Math.max(20, Math.floor(Math.exp(6.5 + 1.6 * gauss()))),
      sha: `s${i}`,
    });
  }
  return entries;
}

const meta = (name: string) => ({ ...META, name });
const build = (n: number, seed: string, name: string, maxFiles?: number) =>
  buildRepoModel(generateTree(n, seed), meta(name), maxFiles ? { maxFiles } : {});

export interface NamedRepo {
  name: string;
  repo: RepoModel;
}

export const smallRepo = (): RepoModel => buildRepoModel(SMALL_TREE, META);
export const tinyRepo = (): RepoModel => build(20, "tiny", "tiny");
export const mediumRepo = (): RepoModel => build(500, "medium", "medium");
export const largeRepo = (): RepoModel => build(3000, "large", "large");
export const cappedRepo = (): RepoModel => build(3000, "capped", "capped", 800);
export const hugeRepo = (): RepoModel => build(5000, "huge", "huge");

export function allFiles(folder: FolderNode): FileNode[] {
  return folder.children.flatMap((c) => (c.kind === "file" ? [c] : allFiles(c)));
}

/** Copy of a repo where every file has a known symbol count (as after a deep scan). */
export function withSymbolCounts(repo: RepoModel, count: (f: FileNode) => number): RepoModel {
  const copy = structuredClone(repo);
  for (const f of allFiles(copy.root)) f.symbolCount = count(f);
  return copy;
}
