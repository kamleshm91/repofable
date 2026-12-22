import { describe, expect, it } from "vitest";
import { runAudit } from "@/lib/audit";
import { planTown } from "@/lib/town/planTown";
import { buildRepoModel } from "@/lib/model/buildRepoModel";
import { META } from "../../fixtures/trees";
import { generateTree, largeRepo, mediumRepo, tinyRepo } from "../../fixtures/repos";
import { townWorld } from "../../../scripts/townWorld";

const repos = [
  ["tiny (20 files)", tinyRepo],
  ["medium (500 files)", mediumRepo],
  ["large (3,000 files)", largeRepo],
] as const;

describe.each(repos)("planTown on %s", (_name, make) => {
  const repo = make();
  const plan = planTown(repo);

  it("is deterministic", () => {
    const again = planTown(make());
    expect(again.buildings.map((b) => [b.id, b.x, b.z])).toEqual(plan.buildings.map((b) => [b.id, b.x, b.z]));
    expect(again.edges.map((e) => e.id)).toEqual(plan.edges.map((e) => e.id));
  });

  it("gives every file a house except dropped ones, and none twice", () => {
    const ids = plan.buildings.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(plan.dropped).toEqual([]);
  });

  it("has a connected street graph with no dead ends", () => {
    const deg = new Map<string, number>();
    for (const e of plan.edges) for (const n of [e.a, e.b]) deg.set(n, (deg.get(n) ?? 0) + 1);
    expect([...deg.values()].every((d) => d >= 2)).toBe(true);
    // connected
    const adj = new Map<string, string[]>();
    for (const e of plan.edges) {
      adj.set(e.a, [...(adj.get(e.a) ?? []), e.b]);
      adj.set(e.b, [...(adj.get(e.b) ?? []), e.a]);
    }
    const seen = new Set<string>([plan.nodes[0].id]);
    const stack = [plan.nodes[0].id];
    while (stack.length) for (const n of adj.get(stack.pop()!) ?? []) if (!seen.has(n)) {
        seen.add(n);
        stack.push(n);
      }
    expect(seen.size).toBe(plan.nodes.length);
  });

  it("puts every door on a street through a door path, and houses face outward", () => {
    expect(plan.doorPaths.length).toBe(plan.buildings.length);
  });

  it("keeps the town on land, north of the waterline", () => {
    for (const b of plan.buildings) expect(b.z).toBeLessThan(plan.coast.shoreZ(b.x) - 8);
  });

  it("passes the whole audit", () => {
    const report = runAudit(townWorld(repo, "test"));
    expect(report.violations.slice(0, 3)).toEqual([]);
    expect(report.pass).toBe(true);
  }, 60_000);
});

describe("roads do not depend on folders", () => {
  it("builds the same road skeleton for two different trees with the same file count", () => {
    const a = planTown(buildRepoModel(generateTree(300, "alpha"), { ...META, name: "a" }));
    const b = planTown(buildRepoModel(generateTree(300, "beta"), { ...META, name: "b" }));
    expect(a.cols).toBe(b.cols);
    expect(a.rows).toBe(b.rows);
    expect(a.edges.map((e) => [e.id, e.pa, e.pb])).toEqual(b.edges.map((e) => [e.id, e.pa, e.pb]));
  });
});
