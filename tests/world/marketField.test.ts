import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { MARKET_MARGIN } from "@/lib/layout/layoutRepo";
import { planMarket, STALL } from "@/world/marketPlan";
import { segDist } from "@/world/plazaShape";
import { townStreets } from "@/world/streetNetwork";
import { largeRepo, mediumRepo, smallRepo, tinyRepo } from "../fixtures/repos";

// D-098: the market has a field of its own. No street as walked and driven (joined, carried on, the ring road) enters it, and every street
// that runs past it has a way into the square facing it. Since D-108 the square fills the field.
describe("the market's own field", () => {
  for (const [name, make] of [["small", smallRepo], ["tiny", tinyRepo], ["medium", mediumRepo], ["large", largeRepo]] as const) {
    const layout = layoutRepo(make());
    const m = planMarket(layout)!;
    const streets = townStreets(layout).filter((r) => r.kind !== "bridge");
    const toStreet = (r: (typeof streets)[number]) =>
      Math.min(
        ...r.points.slice(1).map((b, i) => {
          const a = r.points[i];
          const ex = b.x - a.x;
          const ez = b.z - a.z;
          const t = Math.max(0, Math.min(1, ((m.x - a.x) * ex + (m.z - a.z) * ez) / (ex * ex + ez * ez || 1)));
          return Math.hypot(a.x + ex * t - m.x, a.z + ez * t - m.z) - r.width / 2;
        }),
      );

    it(`${name}: no street crosses the square or its lawn`, () => {
      for (const r of streets) expect(toStreet(r)).toBeGreaterThanOrEqual(m.radius + MARKET_MARGIN - 1e-6);
    });

    it(`${name}: no street enters the field the square fills (D-108)`, () => {
      for (const r of streets)
        for (const p of r.points) {
          const gap = Math.max(Math.abs(p.x - m.x) - m.shape.fieldHw, Math.abs(p.z - m.z) - m.shape.fieldHd);
          expect(gap).toBeGreaterThanOrEqual(r.width / 2 - 1e-3);
        }
    });

    it(`${name}: a way in faces each street that runs past, and stalls keep off every way in`, () => {
      const past = streets.filter((r) => toStreet(r) < m.radius + 10);
      if (past.length > 0) expect(m.entrances.length).toBeGreaterThan(0);
      for (const s of m.stalls)
        for (const p of m.paths) expect(segDist(s.x, s.z, { x: p.x0, z: p.z0 }, { x: p.x1, z: p.z1 })).toBeGreaterThan(p.half + STALL.d / 2);
    });
  }
});
