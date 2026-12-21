import { describe, expect, it } from "vitest";
import { buildRepoModel } from "@/lib/model/buildRepoModel";
import type { FileNode, FolderNode, RepoModel } from "@/types";
import { META, SMALL_TREE, blob } from "../../fixtures/trees";

type Node = FolderNode | FileNode;

function walk(folder: FolderNode, visit: (n: Node) => void): void {
  visit(folder);
  for (const c of folder.children) {
    if (c.kind === "folder") walk(c, visit);
    else visit(c);
  }
}

const allNodes = (m: RepoModel): Node[] => {
  const out: Node[] = [];
  walk(m.root, (n) => out.push(n));
  return out;
};

const find = (m: RepoModel, path: string) => allNodes(m).find((n) => n.path === path);

/** Invariants 1 to 3 from docs/data-model.md section 8. */
function expectInvariants(m: RepoModel) {
  const nodes = allNodes(m);

  // 1. unique ids
  const ids = nodes.map((n) => n.id);
  expect(new Set(ids).size).toBe(ids.length);

  // 2. stable ordering: folders first, then case-insensitive name, ties by raw string
  for (const n of nodes) {
    if (n.kind !== "folder") continue;
    const kids = n.children;
    for (let i = 1; i < kids.length; i++) {
      const [a, b] = [kids[i - 1], kids[i]];
      if (a.kind !== b.kind) {
        expect(a.kind, `${n.path}: folders before files`).toBe("folder");
      } else {
        const [la, lb] = [a.name.toLowerCase(), b.name.toLowerCase()];
        expect(la < lb || (la === lb && a.name < b.name), `${n.path}: ${a.name} < ${b.name}`).toBe(true);
      }
    }
  }

  // 3. folder stats equal the sum over children (a synthetic folder carries preset stats)
  for (const n of nodes) {
    if (n.kind !== "folder") continue;
    if (n.synthetic) {
      expect(n.children).toEqual([]);
      continue;
    }
    let fileCount = 0;
    let totalBytes = 0;
    for (const c of n.children) {
      if (c.kind === "file") {
        fileCount += 1;
        totalBytes += c.bytes;
      } else {
        fileCount += c.stats.fileCount;
        totalBytes += c.stats.totalBytes;
      }
    }
    expect(n.stats, n.path || "root").toEqual({ fileCount, totalBytes });
  }
  expect(m.stats.fileCount).toBe(m.root.stats.fileCount);
  expect(m.stats.totalBytes).toBe(m.root.stats.totalBytes);
}

describe("buildRepoModel", () => {
  const model = buildRepoModel(SMALL_TREE, META);

  it("satisfies invariants 1 to 3", () => expectInvariants(model));

  it("builds ids from the repo id", () => {
    expect(model.id).toBe(`github:acme/todo@${META.sha}`);
    expect(model.root.id).toBe(`${model.id}:/`);
    expect(find(model, "src")?.id).toBe(`${model.id}:src/`);
    expect(find(model, "src/index.ts")?.id).toBe(`${model.id}:src/index.ts`);
  });

  it("drops ignored files, submodules and symlinks and counts them", () => {
    for (const p of [
      "package-lock.json",
      "src/logo.png",
      "src/bundle.min.js",
      "node_modules/left-pad/index.js",
      "dist/out.js",
      "docs/big-data.json",
      "vendor-sub",
      "link",
    ]) {
      expect(find(model, p), p).toBeUndefined();
    }
    expect(model.stats.skippedCount).toBe(8);
    expect(find(model, "node_modules")).toBeUndefined(); // no empty folders from ignored content
  });

  it("keeps oversized code but marks it as not parsed", () => {
    const f = find(model, "src/generated.ts") as FileNode;
    expect(f.parseStatus).toBe("skipped_large");
  });

  it("detects language and parse status", () => {
    expect((find(model, "src/App.tsx") as FileNode).language).toBe("tsx");
    expect((find(model, "src/lib/util.py") as FileNode).language).toBe("python");
    expect((find(model, "README.md") as FileNode).parseStatus).toBe("unsupported");
    expect((find(model, "src/index.ts") as FileNode).parseStatus).toBe("unparsed");
  });

  it("flags entry point candidates only on code files", () => {
    expect((find(model, "src/index.ts") as FileNode).isEntryPoint).toBe(true);
    expect((find(model, "src/App.tsx") as FileNode).isEntryPoint).toBe(true);
    expect((find(model, "src/app.test.ts") as FileNode).isEntryPoint).toBeUndefined();
    expect((find(model, "README.md") as FileNode).isEntryPoint).toBeUndefined();
  });

  it("computes stats", () => {
    expect(model.stats.truncated).toBe(false);
    expect(model.stats.folderCount).toBe(3); // root, src, src/lib
    expect(model.stats.languages).toEqual({ other: 2, tsx: 1, typescript: 3, python: 1, javascript: 2 });
  });

  it("is independent of input order and deterministic", () => {
    const shuffled = [...SMALL_TREE].reverse();
    expect(JSON.stringify(buildRepoModel(shuffled, META))).toBe(JSON.stringify(model));
    expect(JSON.stringify(buildRepoModel(SMALL_TREE, META))).toBe(JSON.stringify(model));
  });

  it("handles an empty tree", () => {
    const m = buildRepoModel([], META);
    expect(m.root.children).toEqual([]);
    expect(m.stats).toMatchObject({ fileCount: 0, folderCount: 1, truncated: false });
    expectInvariants(m);
  });
});

describe("buildRepoModel cap", () => {
  // 3 folders: a (10 files), b (6 files), root (2 files). Sizes grow with the index.
  const entries = [
    ...Array.from({ length: 10 }, (_, i) => blob(`a/f${i}.ts`, 100 + i)),
    ...Array.from({ length: 6 }, (_, i) => blob(`b/g${i}.ts`, 10 + i)),
    blob("x.ts", 5),
    blob("y.ts", 6),
  ];

  it("does nothing at or under the cap", () => {
    const m = buildRepoModel(entries, META, { maxFiles: 18 });
    expect(m.stats.truncated).toBe(false);
    expect(allNodes(m).some((n) => n.kind === "folder" && n.synthetic)).toBe(false);
  });

  it("keeps the largest files per folder and adds a synthetic collection", () => {
    const m = buildRepoModel(entries, META, { maxFiles: 10 });
    expect(m.stats.truncated).toBe(true);
    expectInvariants(m);

    const nodes = allNodes(m);
    const files = nodes.filter((n): n is FileNode => n.kind === "file");
    const synthetic = nodes.filter((n): n is FolderNode => n.kind === "folder" && !!n.synthetic);

    // Fits the budget and uses all of it: kept files plus one placeholder per overflowing folder.
    expect(files.length + synthetic.length).toBe(10);
    expect(synthetic.length).toBeGreaterThan(0);

    // Nothing is lost silently: total file count and bytes are unchanged.
    expect(m.stats.fileCount).toBe(entries.length);
    expect(m.stats.totalBytes).toBe(entries.reduce((s, e) => s + (e.size ?? 0), 0));

    // In every folder the survivors are a prefix of its files ranked by size.
    for (const dir of ["a", "b"]) {
      const all = entries.filter((e) => e.path.startsWith(`${dir}/`)).map((e) => e.size ?? 0).sort((x, y) => y - x);
      const keptSizes = files.filter((f) => f.path.startsWith(`${dir}/`)).map((f) => f.bytes).sort((x, y) => y - x);
      expect(keptSizes).toEqual(all.slice(0, keptSizes.length));
      const synth = synthetic.find((s) => s.path === `${dir}/__collection__`);
      expect(synth?.stats.fileCount ?? 0).toBe(all.length - keptSizes.length);
      if (synth) {
        expect(synth.name).toBe(`+${synth.stats.fileCount} more`);
        expect(synth.depth).toBe(2);
        expect(synth.stats.fileCount).toBeGreaterThanOrEqual(2); // a 1-file placeholder would save nothing
      }
    }
  });

  it("still shows individual files in a repo with thousands of tiny folders", () => {
    // Regression: a uniform quota once left every file hidden behind placeholders.
    const many = Array.from({ length: 400 }, (_, i) => [blob(`d${i}/a.ts`, 10 + i), blob(`d${i}/b.ts`, 5), blob(`d${i}/c.ts`, 1)]).flat();
    const m = buildRepoModel(many, META, { maxFiles: 700 });
    const nodes = allNodes(m);
    const files = nodes.filter((n) => n.kind === "file");
    const synthetic = nodes.filter((n) => n.kind === "folder" && n.synthetic);
    // 400 placeholders (one per folder) leave exactly 300 slots for the biggest files.
    expect(files.length).toBe(300);
    expect(files.length + synthetic.length).toBe(700);
    expect(m.stats.fileCount).toBe(1200);
    expectInvariants(m);
  });

  it("keeps entry points when capping, even if they are the smallest files", () => {
    const files = [
      ...Array.from({ length: 12 }, (_, i) => blob(`src/big${i}.ts`, 1000 + i)),
      blob("src/main.ts", 1), // smallest, but the town hall needs it
      blob("src/deep/index.ts", 1),
    ];
    const m = buildRepoModel(files, META, { maxFiles: 5 });
    expect(m.stats.truncated).toBe(true);
    const kept = allNodes(m).filter((n): n is FileNode => n.kind === "file").map((f) => f.path);
    expect(kept).toContain("src/main.ts");
    expectInvariants(m);
  });

  it("is deterministic when capped, including size ties", () => {
    const tied = Array.from({ length: 30 }, (_, i) => blob(`d/f${i}.ts`, 50));
    const a = buildRepoModel(tied, META, { maxFiles: 8 });
    const b = buildRepoModel([...tied].reverse(), META, { maxFiles: 8 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expectInvariants(a);
  });

  it("copes when even one placeholder per folder exceeds the cap", () => {
    const many = Array.from({ length: 20 }, (_, i) => [blob(`d${i}/a.ts`), blob(`d${i}/b.ts`)]).flat();
    const m = buildRepoModel(many, META, { maxFiles: 5 });
    expect(m.stats.truncated).toBe(true);
    expect(m.stats.fileCount).toBe(40);
    expectInvariants(m);
  });
});
