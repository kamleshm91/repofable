import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { residentsFor } from "@/world/life";
import { LOTS_PER_SIGNAL, planJunctions } from "@/world/junctionPlan";
import { planMonuments } from "@/world/monumentPlan";
import { planStreetside } from "@/world/walk/propPlan";
import { planVendors, RING_HOUSES } from "@/world/walk/vendorPlan";
import { townStreets } from "@/world/streetNetwork";
import { largeRepo, mediumRepo, tinyRepo } from "../fixtures/repos";

// D-096: what a town gets follows its own size and shape, never one repo's numbers.
describe("a town furnished to its size", () => {
  const tiny = layoutRepo(tinyRepo());
  const medium = layoutRepo(mediumRepo());
  const large = layoutRepo(largeRepo());

  it("a hamlet gives way at every corner; a town signals at most one junction per LOTS_PER_SIGNAL houses", () => {
    expect(planJunctions(tiny).filter((j) => j.signal)).toHaveLength(0);
    for (const l of [medium, large]) expect(planJunctions(l).filter((j) => j.signal).length).toBeLessThanOrEqual(Math.floor(l.lots.length / LOTS_PER_SIGNAL));
    expect(planJunctions(large).some((j) => j.signal)).toBe(true);
  });

  it("ring-road stalls grow with the houses, at least two", () => {
    for (const l of [tiny, medium]) {
      const ring = planVendors(l, 6000).filter((v) => v.id.startsWith("ring-road")).length;
      expect(ring).toBeLessThanOrEqual(Math.max(2, Math.ceil(l.lots.length / RING_HOUSES)));
    }
  });

  it("residents never outnumber two to a house in a hamlet", () => {
    expect(residentsFor([{ x: 0, z: 0 }])).toBe(2);
    expect(residentsFor([])).toBe(0);
  });

  it("a short furniture budget is spread over every street, not spent on the first ones", () => {
    const full = planStreetside(large, 2.4, 1e6);
    const cap = Math.floor(full.length / 4);
    const thin = planStreetside(large, 2.4, cap);
    expect(thin).toHaveLength(cap);
    // The street of each piece: the nearest one. Furnished streets under the cap are most of those furnished without it.
    const streets = townStreets(large).filter((r) => r.kind !== "bridge");
    const owner = (x: number, z: number) => {
      let best = "";
      let d = Infinity;
      for (const r of streets) for (const p of r.points) if (Math.hypot(p.x - x, p.z - z) < d) [best, d] = [r.id, Math.hypot(p.x - x, p.z - z)];
      return best;
    };
    const sample = (items: typeof full) => new Set(items.filter((_, i) => i % 7 === 0).map((it) => owner(it.x, it.z)));
    const all = sample(full);
    const some = new Set(thin.map((it) => owner(it.x, it.z)));
    expect([...all].filter((id) => some.has(id)).length / all.size).toBeGreaterThan(0.8);
  });

  it("monuments stand a fair share of the town apart", () => {
    const ms = planMonuments(large, 6000);
    const apart = Math.max(20, Math.sqrt((large.bounds.width * large.bounds.depth) / 24) / 2);
    for (const a of ms) for (const b of ms) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(apart - 1e-6);
  });
});
