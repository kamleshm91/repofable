import { describe, expect, it } from "vitest";
import { planIsland, isOnIsland } from "@/world/island";
import { cruiserAt, pingPong, planHarbor } from "@/world/walk/harborPlan";

const island = planIsland({ width: 300, depth: 220 }, 200);

describe("harbor plan (S5)", () => {
  const plan = planHarbor(island, undefined, "seed", 10, true);
  it("never invents dependency boats: none without parsed imports", () => {
    expect(planHarbor(island, undefined, "seed", 10).boats).toEqual([]);
  });
  it("puts a pier on the south shore that the courier may walk on, and moors boats beside it, in the water", () => {
    expect(plan.pier.z1).toBeGreaterThan(island.depth / 2);
    const mid = { x: plan.pier.x, z: plan.pier.z1 - 1 };
    expect(isOnIsland(island, mid.x, mid.z)).toBe(false);
    expect(isOnIsland({ ...island, extra: plan.walkable }, mid.x, mid.z)).toBe(true);
    for (const b of plan.boats) {
      expect(b.z).toBeGreaterThan(island.depth / 2);
      expect(Math.abs(b.x - plan.pier.x)).toBeGreaterThan(plan.pier.width / 2);
    }
    expect(plan.boats.map((b) => b.side)).toContain(1);
    expect(plan.boats.map((b) => b.side)).toContain(-1);
  });
  it("sails boats back and forth in lanes past the moorings", () => {
    for (const c of plan.cruisers) {
      expect(c.z).toBeGreaterThan(plan.pier.z1);
      const xs = [0, 20, 60, 120, 400].map((t) => cruiserAt(c, t).x);
      for (const x of xs) expect(x).toBeGreaterThanOrEqual(c.x0 - 1e-6);
      for (const x of xs) expect(x).toBeLessThanOrEqual(c.x1 + 1e-6);
    }
    expect(pingPong(130, 100).s).toBeCloseTo(70);
  });
  it("is deterministic", () => {
    expect(planHarbor(island, undefined, "seed", 10, true)).toEqual(plan);
  });
});
