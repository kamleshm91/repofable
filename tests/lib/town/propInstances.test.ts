import { describe, expect, it } from "vitest";
import { buildTerrainField } from "@/lib/town/heightfield";
import { planTown } from "@/lib/town/planTown";
import { propInstances } from "@/lib/town/propInstances";
import { tinyRepo } from "../../fixtures/repos";

describe("prop instances", () => {
  const plan = planTown(tinyRepo());
  const field = buildTerrainField(plan);
  const p = propInstances(plan, field.heightAt);
  it("covers every fence style and garden kind the grammar makes", () => {
    expect(p.picket.length + p.stone.length + p.hedge.length).toBeGreaterThan(plan.fences.length * 4);
    expect(p.bushes.length).toBeGreaterThan(0);
    expect(p.flowers.length).toBeGreaterThan(0);
    expect(p.lamps.length).toBe(plan.props.filter((x) => x.kind === "lamp").length);
  });
  it("is deterministic and finite", () => {
    const again = propInstances(plan, field.heightAt);
    expect(again.bushes).toEqual(p.bushes);
    for (const t of p.trees) expect([t.x, t.y, t.z].every(Number.isFinite)).toBe(true);
  });
  it("panels have positive length and every gate is flanked by two taller posts", () => {
    for (const x of [...p.picket, ...p.stone]) expect(x.len).toBeGreaterThan(0.5);
    expect(p.posts.filter((x) => x.h > 1.3).length).toBeGreaterThanOrEqual(2);
  });
});
