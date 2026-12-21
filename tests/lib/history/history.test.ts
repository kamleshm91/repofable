import { describe, expect, it } from "vitest";
import { MemoryCache } from "@/lib/github/cache";
import type { RawCommit, RawCommitFile } from "@/lib/github/api";
import { deriveHistory, type CommitWithFiles } from "@/lib/history/derive";
import { loadHistory, parseLimit } from "@/lib/history/loadHistory";
import { GROWTH_COMMITS, growthAt, isBuilt, isHotAt, isMossy } from "@/lib/history/timeline";
import { SMALL_TREE } from "../../fixtures/trees";
import { fakeApi } from "../../fixtures/fakeApi";

const c = (i: number, files: RawCommitFile[], author = "ann"): CommitWithFiles => ({ sha: `s${i}`, date: `2024-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`, author, message: `commit ${i}`, files });

describe("deriveHistory", () => {
  const h = deriveHistory(
    [
      c(0, [{ path: "a.ts", status: "added" }, { path: "b.ts", status: "added" }]),
      c(1, [{ path: "a.ts", status: "modified" }, { path: "old.ts", status: "modified" }], "bob"),
      c(2, [{ path: "b.ts", status: "renamed", previousPath: "b0.ts" }, { path: "c.ts", status: "added" }, { path: "a.ts", status: "removed" }]),
      c(3, [{ path: "a.ts", status: "added" }]),
    ],
    true,
  );

  it("records first seen, last changed and removals by path", () => {
    expect(h.firstSeen).toEqual({ "a.ts": 3, "b.ts": 0, "c.ts": 2 });
    expect(h.lastChanged["a.ts"]).toBe(3);
    expect(h.lastChanged["old.ts"]).toBe(1);
    expect(h.removedAt).toEqual({ "b0.ts": 2 }); // a.ts came back, so it is not removed
    expect(h.truncated).toBe(true);
  });

  it("summarises commits oldest first, with renames as remove plus add", () => {
    expect(h.commits.map((x) => x.sha)).toEqual(["s0", "s1", "s2", "s3"]);
    expect(h.commits[2]).toMatchObject({ added: ["b.ts", "c.ts"], removed: ["b0.ts", "a.ts"] });
  });

  it("counts touches and authors per file", () => {
    expect(h.fileStats["old.ts"]).toEqual({ firstCommitIndex: 1, lastCommitIndex: 1, commitCount: 1, authorCount: 1 });
    expect(h.fileStats["a.ts"].authorCount).toBe(2);
  });
});

describe("timeline", () => {
  const h = deriveHistory([c(0, [{ path: "x.ts", status: "added" }]), c(1, [{ path: "x.ts", status: "modified" }]), c(2, [{ path: "x.ts", status: "modified" }, { path: "y.ts", status: "added" }])], false);
  it("hides houses built later and grows new ones", () => {
    expect(isBuilt(h, "y.ts", 1)).toBe(false);
    expect(isBuilt(h, "y.ts", 2)).toBe(true);
    expect(isBuilt(h, "old.ts", 0)).toBe(true); // predates the window
    expect(growthAt(h, "old.ts", 0)).toBe(1);
    expect(growthAt(h, "y.ts", 2)).toBeLessThan(1);
    expect(growthAt(h, "y.ts", 2 + GROWTH_COMMITS)).toBe(1);
    expect(growthAt(h, "y.ts", 1)).toBe(0);
  });
  it("marks churn and moss", () => {
    expect(isHotAt(h, "x.ts", 2)).toBe(true);
    expect(isHotAt(h, "x.ts", 0)).toBe(false);
    expect(isMossy(h, "old.ts")).toBe(true);
    expect(isMossy(h, "x.ts")).toBe(false);
  });
  it("scrubbing a 500-commit history is cheap", () => {
    const many = deriveHistory(Array.from({ length: 500 }, (_, i) => c(i % 28, [{ path: `f${i}.ts`, status: "added" }, { path: `f${Math.max(0, i - 3)}.ts`, status: "modified" }])), false);
    const start = performance.now();
    for (let t = 0; t < 500; t++) for (let i = 0; i < 500; i += 5) { isBuilt(many, `f${i}.ts`, t); growthAt(many, `f${i}.ts`, t); }
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("loadHistory", () => {
  const raw = (n: number): RawCommit[] => Array.from({ length: n }, (_, i) => ({ sha: `n${n - i}`, date: "2024-01-01T00:00:00Z", author: "a", message: "m" }));
  const make = (n: number) => {
    let fileCalls = 0;
    const api = { ...fakeApi({ entries: SMALL_TREE }), listCommits: async (_o: string, _n: string, _s: string, limit: number) => ({ commits: raw(n).slice(0, limit), truncated: n > limit }), getCommitFiles: async (_o: string, _n: string, sha: string) => (fileCalls++, [{ path: `${sha}.ts`, status: "added" as const }]) };
    return { api, calls: () => fileCalls };
  };
  it("builds the window oldest first, flags truncation, and caches", async () => {
    const { api, calls } = make(20);
    const cache = new MemoryCache();
    const first = await loadHistory("https://github.com/acme/todo", null, 8, { api, cache });
    expect(first.history.commits).toHaveLength(8);
    expect(first.history.truncated).toBe(true);
    expect(first.history.commits[0].sha).toBe("n13");
    expect(first.history.commits[7].sha).toBe("n20"); // the newest commit is last
    const second = await loadHistory("https://github.com/acme/todo", null, 8, { api, cache });
    expect(second.cached).toBe(true);
    expect(calls()).toBe(8);
  });
  it("validates the window size", () => {
    expect(parseLimit(null)).toBe(100);
    expect(parseLimit("500")).toBe(500);
    expect(() => parseLimit("501")).toThrow();
    expect(() => parseLimit("0")).toThrow();
    expect(() => parseLimit("x")).toThrow();
  });
});

import { focusFromParam, focusToParam } from "@/world/navigation";
describe("focus in the address", () => {
  it("round-trips districts and buildings, and sends rooms to their building", () => {
    for (const t of [{ kind: "district", id: "github:a/b@1:src/" }, { kind: "building", id: "github:a/b@1:src/x.ts" }] as const) expect(focusFromParam(focusToParam(t))).toEqual(t);
    expect(focusToParam({ kind: "room", id: "r", fileId: "f" })).toBe("b:f");
    expect(focusToParam({ kind: "town" })).toBeNull();
    expect(focusFromParam("x:y")).toBeNull();
    expect(focusFromParam("")).toBeNull();
  });
});
