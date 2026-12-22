import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { roadProfile } from "@/lib/vehicles/profile";
import { planStrips } from "@/world/Roads";
import { largeRepo } from "../fixtures/repos";

const layout = layoutRepo(largeRepo());

describe("road profile", () => {
  it("gives every street a footpath each side and a carriageway that fits its lanes", () => {
    for (const w of [14, 10, 8, 6.5]) {
      const p = roadProfile(w);
      expect(p.carriage + 2 * p.walk).toBeCloseTo(w);
      expect(p.laneWidth).toBeGreaterThan(2.9);
      expect(p.lanes).toBe(w >= 10 ? 2 : 1);
    }
  });
});

describe("road strips", () => {
  const strips = planStrips(layout.roads);
  it("draw footpaths first, then kerbs, carriageways and lane marks", () => {
    const order = ["soil", "walk", "kerb", "road", "mark"];
    const idx = strips.map((s) => order.indexOf(s.layer));
    expect(idx).toEqual([...idx].sort((a, b) => a - b));
  });
  it("mark the centre of two-lane streets", () => {
    expect(layout.roads.some((r) => r.kind === "street" && r.width >= 10)).toBe(true);
    expect(strips.filter((s) => s.layer === "mark").length).toBeGreaterThan(20);
  });
});
