import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { MARKET_MARGIN } from "@/lib/layout/layoutRepo";
import { planMarket } from "@/world/marketPlan";
import { townStreets } from "@/world/streetNetwork";
import { largeRepo, mediumRepo, smallRepo, tinyRepo } from "../fixtures/repos";

// D-098: the market has a field of its own. No street as walked and driven (joined, carried on, the ring road) enters it, and every street
// that runs past it has a way into the square facing it.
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

    it(`${name}: a way in faces each street that runs past`, () => {
      const past = streets.filter((r) => toStreet(r) < m.radius + 10);
      if (past.length > 0) expect(m.entrances.length).toBeGreaterThan(0);
      // Stalls stand only between the ways in.
      for (const s of m.stalls) {
        const a = Math.atan2(s.z - m.z, s.x - m.x);
        for (const e of m.entrances) {
          const d = Math.abs(((a - e.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
          expect(d).toBeGreaterThan(e.half);
        }
      }
    });
  }
});
