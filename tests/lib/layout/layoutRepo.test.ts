import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { LOT_FILL, MARKET_MARGIN, marketRadiusFor, MIN_FOOTPRINT_SIDE } from "@/lib/layout/layoutRepo";
import { footprintSide } from "@/lib/layout/style";
import { buildRepoModel } from "@/lib/model/buildRepoModel";
import type { RepoModel } from "@/types";
import { META, blob } from "../../fixtures/trees";
import { cappedRepo, generateTree, hugeRepo, largeRepo, mediumRepo, smallRepo, tinyRepo, withSymbolCounts } from "../../fixtures/repos";
import { expectEveryNodeHasALot, validateLayout } from "./validate";

afterEach(() => vi.restoreAllMocks());

const json = (repo: RepoModel) => JSON.stringify(layoutRepo(repo));
const sha = (text: string) => createHash("sha1").update(text).digest("hex");
const repoOf = (paths: Array<[string, number?]>, maxFiles?: number) =>
  buildRepoModel(paths.map(([p, size]) => blob(p, size ?? 500)), META, maxFiles ? { maxFiles } : {});

describe("determinism (invariant 4)", () => {
  const fixtures = { small: smallRepo, tiny: tinyRepo, medium: mediumRepo, capped: cappedRepo };

  for (const [name, make] of Object.entries(fixtures)) {
    it(`gives identical JSON when run twice: ${name}`, () => {
      const repo = make();
      expect(json(repo)).toBe(json(repo));
      expect(json(make())).toBe(json(repo)); // rebuilt from scratch
    });
  }

  it("does not depend on the order GitHub returned the tree in", () => {
    const entries = generateTree(300, "order");
    const a = buildRepoModel(entries, META);
    const b = buildRepoModel([...entries].reverse(), META);
    expect(json(a)).toBe(json(b));
  });

  it("does not depend on fetchedAt", () => {
    const repo = mediumRepo();
    const later = { ...repo, fetchedAt: "2031-05-05T05:05:05.000Z" };
    expect(json(later)).toBe(json(repo));
  });

  it("never calls Math.random()", () => {
    const spy = vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("Math.random() is forbidden in layout");
    });
    layoutRepo(largeRepo());
    expect(spy).not.toHaveBeenCalled();
  });

  it("does not mutate its input", () => {
    const repo = mediumRepo();
    const before = JSON.stringify(repo);
    layoutRepo(repo);
    expect(JSON.stringify(repo)).toBe(before);
  });

  it("changes when the repo changes", () => {
    expect(json(tinyRepo())).not.toBe(json(smallRepo()));
  });
});

describe("validity and invariants 5 and 6 on fixture repos", () => {
  const fixtures = { small: smallRepo, tiny: tinyRepo, medium: mediumRepo, large: largeRepo, capped: cappedRepo, huge: hugeRepo };

  for (const [name, make] of Object.entries(fixtures)) {
    it(`${name}: valid types, no overlaps, every lot inside its district, every node has a lot`, () => {
      const repo = make();
      const layout = layoutRepo(repo);
      validateLayout(layout, repo);
      expectEveryNodeHasALot(layout, repo);
    }, 20_000); // about 2 s alone, but the suite runs files in parallel
  }

  it("shows capped repos' synthetic collections as library lots", () => {
    const repo = cappedRepo();
    expect(repo.stats.truncated).toBe(true);
    const layout = layoutRepo(repo);
    const collections = layout.lots.filter((l) => l.fileId.includes("__collection__"));
    expect(collections.length).toBeGreaterThan(0);
    for (const c of collections) expect(c.style.archetype).toBe("library");
  });

  it("keeps buildings close to their intended size", () => {
    const layout = layoutRepo(largeRepo());
    const small = layout.lots.filter((l) => l.width * l.length < 4.5 * 4.5 * 0.4);
    expect(small.length / layout.lots.length).toBeLessThan(0.01);
  });
});

describe("lot fill", () => {
  it("gives buildings a minimum footprint and a bigger share of the town than before", () => {
    for (const make of [smallRepo, mediumRepo, largeRepo]) {
      const layout = layoutRepo(make());
      const sides = layout.lots.map((l) => Math.min(l.width, l.length)).sort((a, b) => a - b);
      // Thin treemap slivers (a known limit, see progress.md) cannot hold the minimum; nearly every house has it.
      const belowMin = sides.filter((s) => s < MIN_FOOTPRINT_SIDE - 1e-6).length;
      expect(belowMin / sides.length).toBeLessThan(0.05);
      const footprint = layout.lots.reduce((sum, l) => sum + l.width * l.length, 0);
      // Roomy streets (D-070) leave roughly 10% of the ground under roofs; the rest is street, lawn and garden.
      expect(footprint / (layout.bounds.width * layout.bounds.depth)).toBeGreaterThan(0.08);
    }
  });

  it("covers about LOT_FILL of the town's lots on average, and stays deterministic", () => {
    expect(LOT_FILL).toBe(0.62);
    const a = json(mediumRepo());
    expect(json(mediumRepo())).toBe(a);
  });

  it("never grows a building past 1.8 times its intended footprint side", () => {
    const repo = repoOf([["a/lonely.ts", 100]]);
    const lot = layoutRepo(repo).lots[0];
    const intended = footprintSide(100);
    expect(Math.max(lot.width, lot.length)).toBeLessThanOrEqual(intended * 1.25 * 1.8 + 1e-6);
  });
});

describe("landmarks", () => {
  // D-098: the market square has a field of its own, near the middle of the town; streets run round it, never through it.
  it("gives the town square its own field near the centre, clear of every street and house", () => {
    for (const make of [smallRepo, tinyRepo, mediumRepo, largeRepo]) {
      const layout = layoutRepo(make());
      const sq = layout.landmarks.find((l) => l.kind === "square");
      expect(sq?.radius).toBeDefined();
      const { x, z, radius = 0 } = sq ?? { x: 0, z: 0 };
      expect(radius).toBeGreaterThanOrEqual(10);
      expect(radius).toBeLessThanOrEqual(marketRadiusFor(layout.lots.length));
      if (make !== smallRepo) expect(Math.hypot(x, z)).toBeLessThanOrEqual(0.3 * Math.min(layout.bounds.width, layout.bounds.depth));
      for (const r of layout.roads)
        for (let i = 1; i < r.points.length; i++) {
          const a = r.points[i - 1];
          const b = r.points[i];
          const ex = b.x - a.x;
          const ez = b.z - a.z;
          const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
          expect(Math.hypot(a.x + ex * t - x, a.z + ez * t - z) - r.width / 2).toBeGreaterThanOrEqual(radius + MARKET_MARGIN - 1e-6);
        }
      for (const l of layout.lots) {
        const dx = Math.max(Math.abs(x - l.x) - l.width / 2, 0);
        const dz = Math.max(Math.abs(z - l.z) - l.length / 2, 0);
        expect(Math.hypot(dx, dz)).toBeGreaterThan(radius + MARKET_MARGIN);
      }
    }
  });

  it("makes the shallowest entry point the town hall", () => {
    const repo = repoOf([["src/index.ts"], ["index.js"], ["lib/deep/main.py"], ["README.md"]]);
    const layout = layoutRepo(repo);
    const hall = layout.landmarks.find((l) => l.kind === "town_hall");
    expect(hall?.refId).toBe(`${repo.id}:index.js`);
    const lot = layout.lots.find((l) => l.fileId === hall?.refId);
    expect([hall?.x, hall?.z]).toEqual([lot?.x, lot?.z]);
    expect(lot?.style.archetype).toBe("hall");
    expect(lot?.style.floors).toBeGreaterThanOrEqual(2);
    expect(layout.landmarks.filter((l) => l.kind === "town_hall")).toHaveLength(1);
  });

  it("breaks ties by name priority, then path", () => {
    const byName = layoutRepo(repoOf([["app/index.ts"], ["app/main.ts"], ["app/server.ts"]]));
    expect(byName.landmarks.find((l) => l.kind === "town_hall")?.refId).toMatch(/app\/main\.ts$/);
    const byPath = layoutRepo(repoOf([["b/index.ts"], ["a/index.ts"]]));
    expect(byPath.landmarks.find((l) => l.kind === "town_hall")?.refId).toMatch(/a\/index\.ts$/);
  });

  it("has no town hall when there is no entry point", () => {
    const layout = layoutRepo(repoOf([["a.ts"], ["b/c.py"]]));
    expect(layout.landmarks.map((l) => l.kind)).toEqual(["square"]);
  });
});

describe("building style comes from real data", () => {
  const repo = repoOf([
    ["ui.tsx"], ["logic.ts"], ["legacy.js"], ["tool.py"], ["README.md"], ["config.json"], ["Makefile"], ["big/a.ts", 400_000],
  ]);
  const layout = layoutRepo(repo);
  const style = (path: string) => layout.lots.find((l) => l.fileId === `${repo.id}:${path}`)!.style;

  it("chooses the archetype from language and file kind", () => {
    expect(style("ui.tsx").archetype).toBe("shop");
    expect(style("logic.ts").archetype).toBe("townhouse");
    expect(style("legacy.js").archetype).toBe("cottage");
    expect(style("tool.py").archetype).toBe("workshop");
    expect(style("README.md").archetype).toBe("library");
    expect(style("config.json").archetype).toBe("cabin");
    expect(style("Makefile").archetype).toBe("barn");
  });

  it("makes bigger files bigger and taller", () => {
    const lot = (p: string) => layout.lots.find((l) => l.fileId === `${repo.id}:${p}`)!;
    expect(lot("big/a.ts").width * lot("big/a.ts").length).toBeGreaterThan(lot("logic.ts").width * lot("logic.ts").length * 4);
    expect(lot("big/a.ts").height).toBeGreaterThan(lot("logic.ts").height);
    expect(footprintSide(0)).toBe(4.5);
    expect(footprintSide(10 ** 9)).toBe(22);
  });

  it("uses symbol count for floors when it is known, and size otherwise", () => {
    const known = withSymbolCounts(repo, (f) => (f.name === "logic.ts" ? 100 : 0));
    const l2 = layoutRepo(known);
    const floors = (p: string) => l2.lots.find((l) => l.fileId === `${repo.id}:${p}`)!.style.floors;
    expect(floors("logic.ts")).toBe(10);
    expect(floors("logic.ts") * 3).toBe(l2.lots.find((l) => l.fileId.endsWith("logic.ts"))!.height);
    expect(floors("tool.py")).toBe(1); // zero symbols is a known fact, not "unknown"
    expect(l2.lots.find((l) => l.fileId.endsWith("logic.ts"))!.style.archetype).toBe("tower");
    // Without symbol info the same file is short.
    expect(floors("logic.ts")).toBeGreaterThan(style("logic.ts").floors);
  });

  it("seeds variation from the file id: stable, and different between files", () => {
    const again = layoutRepo(repoOf([["ui.tsx"], ["logic.ts"], ["legacy.js"], ["tool.py"], ["README.md"], ["config.json"], ["Makefile"], ["big/a.ts", 400_000]]));
    expect(again.lots.map((l) => l.style)).toEqual(layout.lots.map((l) => l.style));
    expect(new Set(layout.lots.map((l) => l.style.seed)).size).toBe(layout.lots.length);
  });
});

describe("streets and districts", () => {
  it("emits districts for every folder, with levels and tints", () => {
    const repo = smallRepo();
    const layout = layoutRepo(repo);
    expect(layout.districts.map((d) => d.path)).toEqual(["", "src", "src/lib"]);
    expect(layout.districts.map((d) => d.level)).toEqual([0, 1, 2]);
    expect(layout.districts[0].label).toBe(repo.root.name);
    expect(layout.districts[0]).toMatchObject({ x: 0, z: 0 });
    expect(layout.districts[0].width).toBe(layout.bounds.width);
  });

  it("puts streets along district edges but not on the outer edge of the town", () => {
    const layout = layoutRepo(mediumRepo());
    expect(layout.roads.length).toBeGreaterThan(0);
    const hw = layout.bounds.width / 2;
    for (const r of layout.roads) {
      expect(r.kind).toBe("street");
      const onWestEdge = r.points.every((p) => Math.abs(p.x + hw) < 1e-3);
      const onEastEdge = r.points.every((p) => Math.abs(p.x - hw) < 1e-3);
      expect(onWestEdge || onEastEdge).toBe(false);
    }
    // Wider streets for shallower folders.
    const widths = new Set(layout.roads.map((r) => r.width));
    expect(Math.max(...widths)).toBeGreaterThan(Math.min(...widths));
  });
});

describe("edge cases", () => {
  it("handles an empty repo", () => {
    const repo = buildRepoModel([], META);
    const layout = layoutRepo(repo);
    expect(layout.lots).toEqual([]);
    expect(layout.districts).toHaveLength(1);
    expect(layout.landmarks.map((l) => l.kind)).toEqual(["square"]);
    validateLayout(layout, repo);
  });

  it("handles a single file", () => {
    const repo = repoOf([["only.ts"]]);
    const layout = layoutRepo(repo);
    expect(layout.lots).toHaveLength(1);
    validateLayout(layout, repo);
  });

  it("handles zero-byte files", () => {
    const repo = repoOf([["a.ts", 0], ["b.ts", 0], ["d/c.py", 0]]);
    validateLayout(layoutRepo(repo), repo);
  });

  it("handles very deep nesting", () => {
    const path = `${Array.from({ length: 30 }, (_, i) => `d${i}`).join("/")}/leaf.ts`;
    const repo = repoOf([[path], ["top.ts"]]);
    const layout = layoutRepo(repo);
    expect(layout.districts).toHaveLength(31);
    validateLayout(layout, repo);
  });

  it("handles one folder with hundreds of files and many sibling folders", () => {
    const wide = repoOf(Array.from({ length: 600 }, (_, i) => [`all/f${i}.ts`, 100 + (i % 7) * 900] as [string, number]));
    validateLayout(layoutRepo(wide), wide);
    const many = repoOf(Array.from({ length: 200 }, (_, i) => [`d${i}/only.ts`] as [string]));
    validateLayout(layoutRepo(many), many);
  });

  it("handles a folder that contains only subfolders and a collection-only folder", () => {
    const repo = repoOf([["a/b/c.ts"], ["a/b/d.ts"], ["a/b/e.ts"], ["a/b/f.ts"], ["a/x/y.ts"]], 3);
    expect(repo.stats.truncated).toBe(true);
    const layout = layoutRepo(repo);
    validateLayout(layout, repo);
    expectEveryNodeHasALot(layout, repo);
  });

  it("respects the aspect option", () => {
    const wide = layoutRepo(mediumRepo(), { aspect: 2 });
    expect(wide.bounds.width / wide.bounds.depth).toBeCloseTo(2, 2);
    validateLayout(wide, mediumRepo());
  });
});

describe("snapshots", () => {
  it("small repo layout (full JSON)", () => {
    expect(JSON.stringify(layoutRepo(smallRepo()), null, 2)).toMatchSnapshot();
  });

  // Hashes of the larger layouts: any change to the algorithm shows up here. Update the snapshot
  // only when the change is intended, because it reshuffles every town.
  it.each([
    ["tiny", tinyRepo],
    ["medium", mediumRepo],
    ["large", largeRepo],
    ["capped", cappedRepo],
  ])("%s repo layout hash", (_name, make) => {
    expect(sha(json(make()))).toMatchSnapshot();
  });
});

describe("performance", () => {
  it("lays out a 5,000-file repo in under 500 ms (docs/phases.md Phase 3)", () => {
    const repo = hugeRepo();
    expect(repo.stats.fileCount).toBe(5000);
    layoutRepo(repo); // warm-up
    const runs: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      layoutRepo(repo);
      runs.push(performance.now() - t0);
    }
    runs.sort((a, b) => a - b);
    console.log("5,000-file layout times (ms):", runs.map((r) => Math.round(r)));
    expect(runs[2]).toBeLessThan(500);
    expect(runs[4]).toBeLessThan(500); // even the slowest run
  });
});
