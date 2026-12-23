import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import type { LayoutModel } from "@/types";
import { DOOR_PATH_WIDTH, doorPathKeepOut, planDoorPaths, townDoorPaths } from "@/world/doorPaths";
import { indexFootprints, pushOut } from "@/world/stream/collision";
import { distToStreet, streetIndex, townStreets } from "@/world/streetNetwork";
import { fitBuildingsToStreets } from "@/world/walk/buildingFit";
import { doorWorld } from "@/world/walk/buildingKit";
import { buildingFootprints } from "@/world/walk/footprints";
import { allProps, planPlotFences, planStreetside } from "@/world/walk/propPlan";
import { planStrips } from "@/world/Roads";
import { largeRepo, mediumRepo, smallRepo } from "../fixtures/repos";

const towns: Array<[string, () => LayoutModel]> = [
  ["small", () => layoutRepo(smallRepo())],
  ["medium", () => layoutRepo(mediumRepo(), { aspect: 1470 / 800 })],
  ["large", () => layoutRepo(largeRepo(), { aspect: 1470 / 800 })],
];
const made = new Map<string, LayoutModel>();
const town = (name: string, make: () => LayoutModel) => {
  if (!made.has(name)) {
    const l = make();
    fitBuildingsToStreets(l);
    made.set(name, l);
  }
  return made.get(name)!;
};
const hallOf = (l: LayoutModel) => l.landmarks.find((m) => m.kind === "town_hall")?.refId;

/** Points every half metre along a walk, with the leg each lies on. */
function samples(points: ReadonlyArray<{ x: number; z: number }>): Array<{ x: number; z: number; leg: number }> {
  const out: Array<{ x: number; z: number; leg: number }> = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5));
    for (let k = 0; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n, leg: i });
  }
  return out;
}

describe("garden walks from the doors to the streets (D-103)", () => {
  for (const [name, make] of towns) {
    it(`${name}: nearly every house has a walk, from its door to a street, through no other house`, () => {
      const layout = town(name, make);
      const streets = townStreets(layout);
      const hall = hallOf(layout);
      const paths = planDoorPaths(layout.lots, streets, hall);
      expect(paths.length / layout.lots.length).toBeGreaterThanOrEqual(0.95);
      const houses = buildingFootprints(layout.lots, hall);
      const world = indexFootprints(houses);
      const near = streetIndex(streets);
      const index = new Map(layout.lots.map((l, i) => [l.fileId, i]));
      const bad: string[] = [];
      for (const p of paths) {
        const i = index.get(p.fileId)!;
        const lot = layout.lots[i];
        const door = doorWorld(lot, lot.fileId === hall);
        if (door && Math.hypot(p.points[0].x - door.x, p.points[0].z - door.z) > 1e-6) bad.push(`${p.fileId}: does not start at the door`);
        const end = p.points[p.points.length - 1];
        if (!near(end.x, end.z, 1).some((s) => distToStreet(s, end.x, end.z) < s.width / 2)) bad.push(`${p.fileId}: ends off the streets`);
        for (const s of samples(p.points)) {
          const hit = world.near(s.x, s.z, 1).find((f) => f !== houses[i] && pushOut(f, s.x, s.z, DOOR_PATH_WIDTH / 2 - 0.05));
          if (hit) {
            bad.push(`${p.fileId}: crosses the house at ${hit.x.toFixed(1)},${hit.z.toFixed(1)}`);
            break;
          }
          // Past the walk out of the door, the walk never turns back across its own house.
          if (s.leg > 1 && pushOut(houses[i], s.x, s.z, DOOR_PATH_WIDTH / 2 - 0.05)) {
            bad.push(`${p.fileId}: crosses its own house`);
            break;
          }
        }
      }
      expect(bad).toEqual([]);
    });
  }

  it("walks are deterministic, straight out of the door where a street is ahead, and one per house at most", () => {
    const layout = town("medium", towns[1][1]);
    const a = planDoorPaths(layout.lots, townStreets(layout), hallOf(layout));
    const b = planDoorPaths(layout.lots, townStreets(layout), hallOf(layout));
    expect(a).toEqual(b);
    expect(new Set(a.map((p) => p.fileId)).size).toBe(a.length);
    // Most houses face a street (courts face their lane): a single straight leg.
    expect(a.filter((p) => p.points.length === 2).length / a.length).toBeGreaterThan(0.85);
    expect(townDoorPaths(layout)).toBe(townDoorPaths(layout));
  });

  it("street furniture, yard planting and plot fences leave the walks open", () => {
    const layout = town("medium", towns[1][1]);
    const onWalk = doorPathKeepOut(townDoorPaths(layout));
    const solid = new Set(["lamp", "bench", "crates", "fence"]);
    const blocking = [...planStreetside(layout, 2.4, 600), ...allProps(layout, 6000), ...planPlotFences(layout, 2.4, 1).items].filter((it) => solid.has(it.asset) || it.asset.startsWith("tree") || it.asset.startsWith("bush"));
    const fences = planPlotFences(layout, 2.4, 1).footprints;
    const bad = [
      ...blocking.filter((it) => it.asset !== "fence" && onWalk(it.x, it.z, 0)).map((it) => `${it.asset}@${it.x.toFixed(1)},${it.z.toFixed(1)}`),
      // A fence: its middle and both ends.
      ...fences.filter((f) => [-1, 0, 1].some((u) => onWalk(f.x + Math.cos(f.rotationY) * f.hw * u, f.z - Math.sin(f.rotationY) * f.hw * u, -0.3))).map((f) => `fence@${f.x.toFixed(1)},${f.z.toFixed(1)}`),
    ];
    expect(bad).toEqual([]);
  });

  it("the street renderer paves the walks under the footpaths", () => {
    const layout = town("small", towns[0][1]);
    const paths = townDoorPaths(layout);
    expect(paths.length).toBeGreaterThan(0);
    const strips = planStrips(townStreets(layout), [], [], [], paths);
    const walkLayer = strips.filter((s) => s.layer === "walk");
    // The walks' strips come first in the footpath layer, so the streets' footpaths are drawn over the ends tucked under them.
    const legs = paths.reduce((n, p) => n + p.points.length - 1, 0);
    expect(walkLayer.slice(0, legs * 2).every((s) => Math.abs(s.width - DOOR_PATH_WIDTH) < 0.4)).toBe(true);
  });
});
