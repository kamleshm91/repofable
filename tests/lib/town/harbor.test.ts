import { describe, expect, it } from "vitest";
import { breakwater, dependencyCounts, harborBoats, packageName } from "@/lib/town/harbor";
import { planTown } from "@/lib/town/planTown";
import type { RepoModel } from "@/types";

function repoWith(imports: Array<string[]>): RepoModel {
  const children = imports.map((specs, i) => ({
    kind: "file", id: `f${i}`, path: `src/f${i}.ts`, name: `f${i}.ts`, ext: "ts", language: "typescript", bytes: 900, sha: "x", loc: 40, parseStatus: "parsed",
    imports: specs.map((s) => ({ specifier: s, external: !s.startsWith("."), resolvedPath: s.startsWith(".") ? "src/a.ts" : undefined })),
  }));
  return { id: "o/r", root: { kind: "folder", id: "root", path: "", name: "r", children } } as unknown as RepoModel;
}

describe("harbor", () => {
  it("names packages", () => {
    expect(packageName("@scope/pkg/deep")).toBe("@scope/pkg");
    expect(packageName("react/jsx-runtime")).toBe("react");
    expect(packageName("os.path")).toBe("os");
  });
  it("counts each package once per file, external only, busiest first", () => {
    const repo = repoWith([["react", "react/x", "./a"], ["react", "lodash"], ["lodash"], ["react"]]);
    expect(dependencyCounts(repo)).toEqual([{ name: "react", uses: 3 }, { name: "lodash", uses: 2 }]);
  });
  it("puts boats on water beside the pier, deterministically, and none when nothing is imported", () => {
    const repo = repoWith([["a"], ["b"], ["c"], ["a"], ["d"], ["e"]]);
    const plan = planTown(repo);
    const boats = harborBoats(repo, plan);
    expect(boats).toHaveLength(5);
    for (const b of boats) {
      expect(b.z).toBeGreaterThan(plan.coast.shoreZ(b.x));
      expect(Math.abs(b.x - plan.coast.pier.x)).toBeGreaterThan(5);
    }
    expect(harborBoats(repo, plan)).toEqual(boats);
    expect(harborBoats(repoWith([[]]), planTown(repoWith([[]])))).toEqual([]);
  });
  it("breakwater rocks stay near the waterline band", () => {
    const plan = planTown(repoWith([["a"]]));
    for (const r of breakwater(plan)) expect(Math.abs(r.z - plan.coast.shoreZ(r.x))).toBeLessThan(60);
  });
});
