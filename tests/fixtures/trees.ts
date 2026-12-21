import type { RawTreeEntry } from "@/lib/model/types";

export const META = {
  owner: "acme",
  name: "todo",
  ref: "main",
  sha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  url: "https://github.com/acme/todo",
  defaultBranch: "main",
  fetchedAt: "2026-01-01T00:00:00.000Z",
};

let n = 0;
export const blob = (path: string, size = 100, extra: Partial<RawTreeEntry> = {}): RawTreeEntry => ({
  path,
  type: "blob",
  mode: "100644",
  size,
  sha: `sha${n++}`,
  ...extra,
});
export const tree = (path: string): RawTreeEntry => ({ path, type: "tree", mode: "040000", sha: `t${n++}` });

/** Small mixed repo: nesting, case-differing names, ignorable junk, an entry point. */
export const SMALL_TREE: RawTreeEntry[] = [
  tree("src"),
  tree("src/lib"),
  blob("README.md", 620),
  blob("package.json", 400),
  blob("package-lock.json", 90_000),
  blob("src/index.ts", 300),
  blob("src/App.tsx", 1200),
  blob("src/app.test.ts", 150),
  blob("src/lib/util.py", 80),
  blob("src/lib/Zeta.js", 70),
  blob("src/lib/alpha.js", 60),
  blob("src/logo.png", 5000),
  blob("src/bundle.min.js", 9000),
  blob("node_modules/left-pad/index.js", 50),
  blob("dist/out.js", 50),
  blob("docs/big-data.json", 900_000), // oversized non-code: dropped
  blob("src/generated.ts", 700_000), // oversized code: kept, not parsed
  { path: "vendor-sub", type: "commit", mode: "160000", sha: "sub" },
  blob("link", 5, { mode: "120000" }),
];
