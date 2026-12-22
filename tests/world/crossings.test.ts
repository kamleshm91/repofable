import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { signalLight } from "@/lib/vehicles/signals";
import { animalPose, planVillagers, walkerProgress } from "@/world/life";
import { largeRepo, mediumRepo } from "../fixtures/repos";

// D-092: townspeople cross at the signalled junctions on the zebra, and only when the street they cross has red.
describe("townspeople wait for the lights", () => {
  for (const [name, make] of [["medium", mediumRepo], ["large", largeRepo]] as const) {
    const layout = layoutRepo(make());
    // Enough walkers that a few dozen cross on zebras whatever the town (it has only so many signalled junctions).
    const folk = planVillagers(layout, 200);
    const crossing = folk.filter((v) => v.crossings?.length);

    it(`${name}: routes through signalled junctions cross on the zebras`, () => {
      expect(crossing.length).toBeGreaterThan(3);
      for (const v of crossing) for (const c of v.crossings!) {
        expect(c.s1).toBeGreaterThan(c.s0);
        expect(c.s1 - c.s0).toBeLessThan(14);
      }
    });

    it(`${name}: nobody steps onto a zebra unless that street's traffic has red, and some stand waiting`, () => {
      let waits = 0;
      let entries = 0;
      for (const v of crossing) {
        let prevIn = -1;
        let prevS = walkerProgress(v, 0).s;
        let prevMoving = true;
        for (let t = 0.05; t < 240; t += 0.05) {
          const { s, moving } = walkerProgress(v, t);
          if (!moving) {
            waits++;
            // Standing still means standing still (from the frame it reached the kerb on).
            if (!prevMoving) expect(Math.abs(s - prevS)).toBeLessThan(1e-4);
          }
          prevMoving = moving;
          const at = v.crossings!.findIndex((c) => s > c.s0 + 0.05 && s < c.s1 - 0.05);
          if (at >= 0 && at !== prevIn) {
            const c = v.crossings![at];
            // It has just stepped on (from either kerb): the street it crosses has red.
            expect(signalLight(c.group, t + c.offset)).toBe("red");
            entries++;
          }
          prevIn = at;
          prevS = s;
        }
      }
      expect(entries).toBeGreaterThan(5);
      expect(waits).toBeGreaterThan(10);
    });

    it(`${name}: a walker's position depends on the time alone`, () => {
      const again = planVillagers(layout, 200).filter((v) => v.crossings?.length);
      const v = crossing[0];
      const w = again[0];
      // Asked in a different order (forward, then back in time), the answer is the same.
      for (const t of [50, 120, 7, 200, 120]) expect(animalPose(w, t)).toEqual(animalPose(v, t));
    });
  }
});
