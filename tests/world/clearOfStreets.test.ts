import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { KINDS } from "@/lib/vehicles";
import { joinStreets } from "@/lib/vehicles/join";
import { boxOnStreet, distToStreet, kerbPose, townStreets } from "@/world/streetNetwork";
import { buildCollision } from "@/world/stream/collision";
import { buildingFootprints } from "@/world/walk/footprints";
import { DISTRICT_SIGN_BLOCK, planDistrictSigns } from "@/world/walk/propPlan";
import { PLAYER_SCALE } from "@/world/walk/state";
import { planVehiclePlan } from "@/world/walk/vehiclePlan";
import { largeRepo, mediumRepo } from "../fixtures/repos";

// D-090: nothing that stands still may stand in the way: no house on a street, no board or parked cart on a street or its footpath.
describe("houses, boards and parked vehicles keep off the streets", () => {
  for (const [name, make, aspect] of [["medium", mediumRepo, 1.6], ["large", largeRepo, 1.6], ["medium wide", mediumRepo, 1.84], ["medium tall", mediumRepo, 1.2]] as const) {
    const layout = layoutRepo(make(), { aspect });
    const streets = townStreets(layout).filter((r) => r.kind === "street");

    it(`${name}: no street, carried-on ends and the ring included, runs into a house`, () => {
      const hits = layout.lots.filter((l) => boxOnStreet({ x: l.x, z: l.z, hw: l.width / 2, hd: l.length / 2, rotationY: l.rotationY }, streets, -0.2));
      expect(hits.map((l) => l.fileId)).toEqual([]);
    });

    it(`${name}: every district board stands off every street and footpath`, () => {
      const signs = planDistrictSigns(layout, PLAYER_SCALE);
      expect(signs.length).toBeGreaterThan(10);
      for (const sp of signs) expect(boxOnStreet({ x: sp.x, z: sp.z, hw: DISTRICT_SIGN_BLOCK.hw * sp.scale, hd: DISTRICT_SIGN_BLOCK.hd * sp.scale, rotationY: sp.rotationY }, streets)).toBe(false);
    });

    it(`${name}: parked vehicles stand on the verge, never on a street or footpath`, () => {
      const vp = planVehiclePlan(layout, buildCollision(layout, [], buildingFootprints(layout.lots, undefined)));
      expect(vp.parked.length).toBeGreaterThan(20);
      for (const p of vp.parked) expect(boxOnStreet({ x: p.x, z: p.z, hw: KINDS[p.kind].halfWidth, hd: KINDS[p.kind].length / 2, rotationY: p.rotationY }, streets)).toBe(false);
    });
  }

  it("a street is not carried on through a house", () => {
    const roads = [
      { id: "a", kind: "street", width: 8, points: [{ x: 0, z: 0 }, { x: 40, z: 0 }] },
      { id: "b", kind: "street", width: 8, points: [{ x: 60, z: -40 }, { x: 60, z: 40 }] },
    ];
    expect(joinStreets(roads)[0].points.at(-1)).toEqual({ x: 60, z: 0 });
    // A house between the end (x 40) and the cross street (x 60).
    const house = (x: number, z: number) => Math.abs(x - 50) < 3 && Math.abs(z) < 3;
    expect(joinStreets(roads, house)[0].points.at(-1)).toEqual({ x: 40, z: 0 });
  });
});

describe("a vehicle left on the street pulls over", () => {
  const streets = [{ id: "s", kind: "street" as const, width: 14, points: [{ x: -100, z: 0 }, { x: 100, z: 0 }] }];

  it("to the verge on its nearer side, turned along the street the way it was heading", () => {
    const p = kerbPose(streets, 10, 2, Math.PI / 2 + 0.3, KINDS.bicycle.halfWidth, KINDS.bicycle.length)!;
    expect(p).not.toBeNull();
    expect(p.z).toBeGreaterThan(7 + KINDS.bicycle.halfWidth);
    expect(Math.abs(p.x - 10)).toBeLessThan(0.01);
    expect(p.heading).toBeCloseTo(Math.PI / 2, 5);
    expect(boxOnStreet({ x: p.x, z: p.z, hw: KINDS.bicycle.halfWidth, hd: KINDS.bicycle.length / 2, rotationY: p.heading }, streets)).toBe(false);
  });

  it("to the other side when its own is blocked, and not at all when it is already off the street", () => {
    const p = kerbPose(streets, 0, 1, 0, KINDS["horse-wagon"].halfWidth, KINDS["horse-wagon"].length, (x, z) => z > 0)!;
    expect(p.z).toBeLessThan(-7);
    expect(distToStreet(streets[0], p.x, p.z)).toBeGreaterThan(7 + KINDS["horse-wagon"].halfWidth);
    expect(kerbPose(streets, 0, 20, 0, 1, 3)).toBeNull();
  });
});
