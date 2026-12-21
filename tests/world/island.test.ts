import { describe, expect, it } from "vitest";
import { isOnIsland, planIsland } from "@/world/island";
import { GROUND_COLOR, PATH_COLOR, districtColor } from "@/world/districtColors";

describe("island", () => {
  it("keeps every corner of the town on land, for any town shape", () => {
    for (const bounds of [{ width: 48, depth: 36 }, { width: 450, depth: 340 }, { width: 4050, depth: 3040 }, { width: 900, depth: 120 }]) {
      const plan = planIsland(bounds, 1000);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) expect(isOnIsland(plan, (sx * bounds.width) / 2, (sz * bounds.depth) / 2)).toBe(true);
      expect(isOnIsland(plan, 0, 0)).toBe(true);
    }
  });

  it("is finite and rounded: far points and the sharp corner of its bounding box are water", () => {
    const plan = planIsland({ width: 450, depth: 340 }, 1000);
    expect(isOnIsland(plan, plan.width, 0)).toBe(false);
    expect(isOnIsland(plan, plan.width / 2 - 0.1, plan.depth / 2 - 0.1)).toBe(false);
    expect(plan.radius).toBeGreaterThan(10);
  });

  it("puts the water's edge beyond where fog is fully opaque", () => {
    const maxDistance = 1000;
    expect(planIsland({ width: 450, depth: 340 }, maxDistance).waterHalf).toBeGreaterThan(maxDistance * 2.6);
  });
});

describe("ground colors", () => {
  it("makes grass the default: no district is ever sand", () => {
    for (const hasSubfolders of [false, true]) {
      for (const tint of [0, 0.3, 0.6, 0.99]) {
        const hex = districtColor({ tint, level: 1 }, hasSubfolders);
        const g = parseInt(hex.slice(3, 5), 16);
        const r = parseInt(hex.slice(1, 3), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        expect(g, `${hex} is green`).toBeGreaterThan(r);
        expect(g).toBeGreaterThan(b);
      }
    }
    expect(GROUND_COLOR).not.toBe(PATH_COLOR);
  });
});
