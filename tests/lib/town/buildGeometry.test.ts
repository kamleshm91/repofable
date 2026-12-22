import { describe, expect, it } from "vitest";
import { buildTown } from "@/lib/town/buildGeometry";
import { buildTerrainField } from "@/lib/town/heightfield";
import { planTown } from "@/lib/town/planTown";
import { tinyRepo } from "../../fixtures/repos";

describe("procedural houses", () => {
  const plan = planTown(tinyRepo());
  const field = buildTerrainField(plan);
  const town = buildTown(plan, field.heightAt);
  it("is deterministic", () => {
    const again = buildTown(planTown(tinyRepo()), buildTerrainField(planTown(tinyRepo())).heightAt);
    expect(again.walls.pos).toEqual(town.walls.pos);
    expect(again.roofs.pos).toEqual(town.roofs.pos);
  });
  it("has valid indices and one normal per vertex in every mesh", () => {
    for (const m of [town.walls, town.roofs, town.trim, town.glass]) {
      const n = m.pos.length / 3;
      expect(m.nor.length).toBe(m.pos.length);
      expect(m.uv.length).toBe(n * 2);
      expect(m.glow.length).toBe(n);
      expect(Math.max(...m.idx)).toBeLessThan(n);
      expect(m.pos.every(Number.isFinite)).toBe(true);
    }
  });
  it("puts every chimney ON its roof: the base is below the roof surface and the top above it", () => {
    expect(town.chimneys.length).toBeGreaterThan(0);
    for (const c of town.chimneys) {
      expect(c.baseY).toBeLessThan(c.roofY - 0.3);
      expect(c.topY).toBeGreaterThan(c.roofY + 0.5);
    }
  });
  it("gives windows with different switch-on hours", () => {
    const g = new Set(town.glass.glow.map((v) => Math.round(v * 10)));
    expect(g.size).toBeGreaterThan(5);
    expect(town.windows).toBeGreaterThan(plan.buildings.length);
  });
});
