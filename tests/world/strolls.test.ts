import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { gaitRate, planCattle } from "@/world/life";
import { planMarkets } from "@/world/marketPlan";
import { benchSpots, planStrolls } from "@/world/strolls";
import { largeRepo, mediumRepo } from "../fixtures/repos";

// D-117: people stroll round a square on curving routes, sit on its benches, and cattle amble at a cow's pace.
describe("strolls round a square", () => {
  for (const [name, repo] of [["medium", mediumRepo], ["large", largeRepo]] as const) {
    const layout = layoutRepo(repo());
    const m = planMarkets(layout)[0];

    it(`${name}: no seat is taken twice, and a seat end is exactly on the bench`, () => {
      const strolls = planStrolls(m, 40, "test");
      expect(strolls.length).toBeGreaterThan(0);
      const spots = benchSpots(m);
      const used = new Set<string>();
      for (const s of strolls)
        for (const [i, seat] of s.seats.entries()) {
          if (!seat) continue;
          const key = `${seat.x.toFixed(3)}:${seat.z.toFixed(3)}`;
          expect(used.has(key)).toBe(false);
          used.add(key);
          expect(spots.some((p) => Math.hypot(p.x - seat.x, p.z - seat.z) < 1e-6)).toBe(true);
          const end = i === 0 ? s.path[0] : s.path[s.path.length - 1];
          expect(Math.hypot(end.x - seat.x, end.z - seat.z)).toBeLessThan(1e-6);
        }
      expect(used.size).toBeLessThanOrEqual(spots.length);
    });

    it(`${name}: routes keep out of the fountain and the beds`, () => {
      for (const s of planStrolls(m, 40, "test"))
        for (const p of s.path) {
          expect(Math.hypot(p.x - m.x, p.z - m.z)).toBeGreaterThan(m.fountainR + 0.3);
          for (const b of m.islands) expect(Math.hypot(p.x - b.x, p.z - b.z)).toBeGreaterThan(b.r);
        }
    });

    it(`${name}: routes curve (no sharp corners) and are the same every time`, () => {
      const a = planStrolls(m, 40, "test");
      expect(planStrolls(m, 40, "test")).toEqual(a);
      for (const s of a) {
        expect(s.path.length).toBeGreaterThan(6);
        for (let i = 2; i < s.path.length; i++) {
          const [p, q, r] = [s.path[i - 2], s.path[i - 1], s.path[i]];
          const h1 = Math.atan2(q.z - p.z, q.x - p.x);
          const h2 = Math.atan2(r.z - q.z, r.x - q.x);
          const turn = Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)));
          // Turning to go back the way it came (at the far end of a walk out) is allowed; anything else is rounded.
          if (turn < 2.9) expect(turn).toBeLessThan(1.2);
        }
      }
    });
  }
});

describe("cattle", () => {
  it("amble at well under a person's pace, and step at that pace", () => {
    const cows = planCattle([{ x: 0, z: 0, rot: 0 }]);
    expect(cows.length).toBe(3);
    for (const c of cows) {
      expect(c.speed).toBeLessThan(0.5);
      expect(gaitRate(c.speed)).toBeLessThan(0.35);
    }
    expect(gaitRate(1.5)).toBeCloseTo(1);
  });
});
