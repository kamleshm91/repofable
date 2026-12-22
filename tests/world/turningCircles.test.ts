import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { activate, attachCircles, KINDS, planRoutes, step, type VehicleKind } from "@/lib/vehicles";
import { planIsland } from "@/world/island";
import { boxOnStreet, distToStreet, townStreets } from "@/world/streetNetwork";
import { circleKeepOut, deadEnds, planTurningCircles, TURN } from "@/world/turningCircles";
import { fitBuildingsToStreets } from "@/world/walk/buildingFit";
import { buildingFootprints } from "@/world/walk/footprints";
import { allProps, walkDecor } from "@/world/walk/propPlan";
import { planWalkScene } from "@/world/walk/scenePlan";
import { planVendors } from "@/world/walk/vendorPlan";
import type { LayoutModel } from "@/types";
import { largeRepo, mediumRepo } from "../fixtures/repos";

/** A copy of a fixture town with some of its streets taken away, so the streets that met them become dead ends. */
function withDeadEnds(base: LayoutModel): LayoutModel {
  const roads = base.roads.filter((r, i) => r.kind !== "street" || i % 4 !== 1);
  return { ...base, roads, lots: base.lots.map((l) => ({ ...l })), decor: [...base.decor], landmarks: [...base.landmarks], districts: [...base.districts] };
}

// D-095: turning circles at dead ends, and kit buildings kept off the streets.
describe("turning circles", () => {
  it("a street end that meets no other street is a dead end; one that meets a street is not", () => {
    const roads = [
      { id: "main", kind: "street" as const, width: 10, points: [{ x: -50, z: 0 }, { x: 50, z: 0 }] },
      { id: "lane", kind: "street" as const, width: 8, points: [{ x: 0, z: 0 }, { x: 0, z: 60 }] },
    ];
    const ends = deadEnds(roads);
    expect(ends.map((e) => [e.roadId, e.atStart])).toEqual([["main", true], ["main", false], ["lane", false]]);
    const lane = ends.find((e) => e.roadId === "lane")!;
    expect([lane.ux, lane.uz]).toEqual([0, 1]);
  });

  it("each circle sits past its street's end, clear of houses, other streets and other circles", () => {
    const layout = withDeadEnds(layoutRepo(largeRepo()));
    const circles = planTurningCircles(layout);
    expect(circles.length).toBeGreaterThan(0);
    const streets = townStreets(layout).filter((r) => r.kind === "street");
    const houses = buildingFootprints(layout.lots, layout.landmarks.find((l) => l.kind === "town_hall")?.refId);
    for (const c of circles) {
      expect(Math.hypot(c.x - c.ex - c.ux * TURN.drive, c.z - c.ez - c.uz * TURN.drive)).toBeLessThan(1e-9);
      for (const o of streets) if (o.id !== c.roadId) expect(distToStreet(o, c.x, c.z)).toBeGreaterThan(o.width / 2 + c.outer);
      for (const h of houses) expect(boxOnStreet(h, [{ points: [{ x: c.x, z: c.z }, { x: c.x, z: c.z }], width: c.outer * 2 }], 0.5)).toBe(false);
      for (const d of circles) if (d !== c) expect(Math.hypot(c.x - d.x, c.z - d.z)).toBeGreaterThan(c.outer + d.outer);
    }
    // Deterministic and cached: the same layout gives the same list.
    expect(planTurningCircles(layout)).toBe(circles);
    expect(planTurningCircles(withDeadEnds(layoutRepo(largeRepo()))).map((c) => c.id)).toEqual(circles.map((c) => c.id));
  });

  it("scenery, stalls and parked carts give way to the circles", () => {
    const layout = withDeadEnds(layoutRepo(largeRepo()));
    const inCircle = circleKeepOut(planTurningCircles(layout));
    for (const p of allProps(layout, 3000)) expect(inCircle(p.x, p.z, 0.5), `${p.asset} at ${p.x},${p.z}`).toBe(false);
    for (const d of walkDecor(layout, 3000)) expect(inCircle(d.x, d.z, 0.5)).toBe(false);
    for (const v of planVendors(layout, 3000)) expect(inCircle(v.x, v.z, 0.5)).toBe(false);
    const scene = planWalkScene(layout, 3000, true, planIsland(layout.bounds, 0));
    for (const p of scene.vplan.parked) expect(inCircle(p.x, p.z, 0)).toBe(false);
    // The planters are solid.
    for (const c of scene.circles) expect(scene.collision.near(c.x, c.z, 0.5).length).toBeGreaterThan(0);
  });

  it("a vehicle at a dead end drives once round the planter and comes back in the other lane", () => {
    const routes = planRoutes([{ id: "lane", points: [{ x: 0, z: 0 }, { x: 0, z: 80 }], width: 10 }], () => false);
    const circle = { x: 0, z: 80 + TURN.drive, ex: 0, ez: 80, ux: 0, uz: 1, drive: TURN.drive };
    const world = attachCircles({ routes, junctions: [], onRoute: [[]], rank: [1] }, [circle]);
    for (const kind of ["bicycle", "stagecoach", "horse-wagon"] as VehicleKind[]) {
      const l = activate({ id: "v", kind, route: 0, s0: 60, dir: 1, speed: 4, colorway: 0, seed: 1 }, world, 0);
      const hw = KINDS[kind].halfWidth;
      let turning = false;
      let went = 0;
      let prev = l.heading;
      for (let i = 0; i < 30 * 60 && !(turning && l.uturn < 0); i++) {
        step(l, 1 / 30, { world, others: [], walkers: [] });
        if (l.uturn >= 0) {
          turning = true;
          const r = Math.hypot(l.x - circle.x, l.z - circle.z);
          // Round the planter, never over it, and inside the paving.
          if (l.z > circle.z - 1) {
            expect(r - hw).toBeGreaterThan(TURN.planter);
            expect(r + hw).toBeLessThan(TURN.drive + TURN.widest + 0.4 + 0.01);
          }
          went = Math.max(went, l.z);
          // The heading turns smoothly (no snap from one frame to the next).
          const dh = Math.atan2(Math.sin(l.heading - prev), Math.cos(l.heading - prev));
          expect(Math.abs(dh)).toBeLessThan(0.25);
        }
        prev = l.heading;
      }
      expect(turning, kind).toBe(true);
      expect(l.uturn).toBe(-1);
      expect(went).toBeGreaterThan(circle.z + TURN.drive - 0.5);
      expect(l.dir).toBe(-1);
      // Back on the street, on the other side.
      for (let i = 0; i < 60; i++) step(l, 1 / 30, { world, others: [], walkers: [] });
      expect(l.z).toBeLessThan(80);
      expect(l.x).toBeGreaterThan(0.5);
    }
  });
});

describe("kit buildings keep off the streets", () => {
  for (const [name, make] of [["medium", mediumRepo], ["large", largeRepo]] as const) {
    it(`${name}: no building stands on a street, and only those that would have are made smaller`, () => {
      const raw = layoutRepo(make());
      const hall = raw.landmarks.find((l) => l.kind === "town_hall")?.refId;
      const before = buildingFootprints(raw.lots, hall);
      const layout = layoutRepo(make());
      fitBuildingsToStreets(layout);
      const after = buildingFootprints(layout.lots, hall);
      const streets = townStreets(layout).filter((r) => r.kind !== "bridge");
      let shrunk = 0;
      after.forEach((f, i) => {
        expect(boxOnStreet(f, streets, 0.2), layout.lots[i].fileId).toBe(false);
        if (f.hw < before[i].hw - 1e-9) {
          shrunk++;
          expect(boxOnStreet(before[i], streets, 0.2)).toBe(true);
        } else expect(f.hw).toBeCloseTo(before[i].hw, 9);
      });
      expect(shrunk).toBeLessThan(layout.lots.length * 0.05);
    });
  }
});
