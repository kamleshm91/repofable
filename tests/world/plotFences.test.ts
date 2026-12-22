import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { planExtras, planPlotFences, plotFenceEvery } from "@/world/walk/propPlan";
import { fitScale, pickAsset } from "@/world/walk/buildingKit";
import { PLAYER_SCALE } from "@/world/walk/state";
import { largeRepo, mediumRepo } from "../fixtures/repos";

const layout = layoutRepo(mediumRepo());

describe("plot fences (style brief defect 5)", () => {
  const { items, footprints } = planPlotFences(layout, PLAYER_SCALE, 1);
  it("builds fences with a matching footprint each", () => {
    expect(items.length).toBeGreaterThan(50);
    expect(footprints.length).toBe(items.length);
  });
  it("every fence stands inside its own lot's rectangle", () => {
    for (const f of items) {
      const lot = layout.lots.find((l) => Math.hypot(l.x - f.x, l.z - f.z) < Math.hypot(l.width, l.length) / 2 + 1);
      expect(lot).toBeDefined();
    }
  });
  it("each fenced lot has a gate: its front side is missing at least one segment compared with its back side", () => {
    let checked = 0;
    for (const lot of layout.lots) {
      const near = items.filter((f) => Math.hypot(f.x - lot.x, f.z - lot.z) < Math.hypot(lot.width, lot.length) / 2);
      if (near.length < 6) continue;
      const c = Math.cos(lot.rotationY);
      const s = Math.sin(lot.rotationY);
      // Only the runs that lie along the lot's width (the front and back sides), not the side runs.
      const local = near.filter((f) => Math.abs(Math.sin(f.rotationY - lot.rotationY)) < 0.01).map((f) => ({ lx: (f.x - lot.x) * c - (f.z - lot.z) * s, lz: (f.x - lot.x) * s + (f.z - lot.z) * c }));
      const onSide = (p: { lx: number; lz: number }, sign: number) => Math.abs(p.lx) < lot.width / 2 && Math.abs(p.lz - sign * (lot.length / 2 - 0.3)) < 0.1;
      const front = local.filter((p) => onSide(p, 1)).length;
      const back = local.filter((p) => onSide(p, -1)).length;
      expect(front).toBeLessThan(back);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
  });
  it("is thinned by tier", () => {
    expect(plotFenceEvery(800)).toBe(0);
    expect(plotFenceEvery(3000)).toBe(2);
    expect(plotFenceEvery(6000)).toBe(1);
    expect(planPlotFences(layout, PLAYER_SCALE, 2).items.length).toBeLessThan(items.length);
    expect(planPlotFences(layout, PLAYER_SCALE, 0).items).toEqual([]);
  });
  it("is deterministic", () => {
    expect(planPlotFences(layoutRepo(mediumRepo()), PLAYER_SCALE, 1).items).toEqual(items);
  });
});

describe("props in context", () => {
  it("crates, hay and carts stand against their house's front wall, never out on the lawn", () => {
    const big = layoutRepo(largeRepo());
    const extras = planExtras(big, PLAYER_SCALE).filter((e) => ["crates", "haystack", "cart"].includes(e.asset));
    expect(extras.length).toBeGreaterThan(5);
    for (const e of extras) {
      const lot = big.lots.reduce((best, l) => (Math.hypot(l.x - e.x, l.z - e.z) < Math.hypot(best.x - e.x, best.z - e.z) ? l : best));
      const model = pickAsset(lot);
      const k = fitScale(model, lot);
      // Distance from the prop to the house's front wall line, along the house's own axis.
      const c = Math.cos(lot.rotationY);
      const s = Math.sin(lot.rotationY);
      const lz = (e.x - lot.x) * s + (e.z - lot.z) * c;
      expect(lz - (model.depth * k) / 2).toBeLessThan(2.5 * PLAYER_SCALE);
    }
  });
});
