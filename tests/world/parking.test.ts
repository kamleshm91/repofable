import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { CAR_PARK_GAP, CAR_PARK_HOUSES, KINDS } from "@/lib/vehicles";
import { planIsland } from "@/world/island";
import { boxOnStreet, townStreets } from "@/world/streetNetwork";
import { planWalkScene } from "@/world/walk/scenePlan";
import { largeRepo, mediumRepo, tinyRepo } from "../fixtures/repos";

// D-099: parked vehicles stand in lay-bys and car parks, never loose on the verge.
describe("lay-bys and car parks", () => {
  for (const [name, make] of [["tiny", tinyRepo], ["medium", mediumRepo], ["large", largeRepo]] as const) {
    const layout = layoutRepo(make());
    const { vplan } = planWalkScene(layout, 6000, true, planIsland(layout.bounds, 0));
    const { pads, parked } = vplan;
    const streets = townStreets(layout).filter((r) => r.kind !== "bridge");
    const local = (p: (typeof pads)[number], x: number, z: number) => {
      const dx = x - p.x;
      const dz = z - p.z;
      return { u: dx * Math.sin(p.angle) + dz * Math.cos(p.angle), v: dx * p.nx + dz * p.nz };
    };

    it(`${name}: every pad is off every street and footpath, and no two overlap`, () => {
      expect(pads.length).toBeGreaterThan(0);
      for (const p of pads) {
        expect(boxOnStreet({ x: p.x, z: p.z, hw: p.depth / 2, hd: p.length / 2, rotationY: p.angle }, streets, 0.2)).toBe(false);
        for (const q of pads) if (q !== p) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(Math.min(p.length, p.depth) / 2 + Math.min(q.length, q.depth) / 2);
      }
    });

    it(`${name}: every parked vehicle stands in a bay of a pad, inside it`, () => {
      expect(parked.length).toBeGreaterThan(0);
      for (const v of parked) {
        const pad = pads.find((p) => {
          const { u, v: w } = local(p, v.x, v.z);
          return Math.abs(u) < p.length / 2 && Math.abs(w) < p.depth / 2;
        });
        expect(pad).toBeDefined();
        // Its body fits the pad: along the street in a lay-by, across it in a car park.
        const k = KINDS[v.kind];
        expect(pad!.kind === "layby" ? pad!.length / pad!.bays : pad!.depth).toBeGreaterThanOrEqual(k.length);
      }
    });

    it(`${name}: a car park near the market, and one more for every ${CAR_PARK_HOUSES} houses, ${CAR_PARK_GAP} apart`, () => {
      const sq = layout.landmarks.find((l) => l.kind === "square")!;
      const parks = pads.filter((p) => p.kind === "carpark");
      expect(parks.length).toBeGreaterThanOrEqual(1);
      expect(Math.min(...parks.map((p) => Math.hypot(p.x - sq.x, p.z - sq.z)))).toBeLessThan((sq.radius ?? 0) + 130);
      expect(parks.length).toBeLessThanOrEqual(1 + Math.min(6, Math.floor(layout.lots.length / CAR_PARK_HOUSES)));
      const extra = parks.slice(1);
      for (const a of extra) for (const b of extra) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(CAR_PARK_GAP);
    });
  }
});
