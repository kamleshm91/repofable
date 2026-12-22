import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { activate, buildWorld, isLoop, planRoutes, step, type Live } from "@/lib/vehicles";
import { planIsland, isOnIsland } from "@/world/island";
import { RING_WIDTH, isClosed, ringRoad, townStreets } from "@/world/streetNetwork";
import { createTintMaterial } from "@/world/walk/glbKit";
import { largeRepo, mediumRepo, tinyRepo } from "../fixtures/repos";

const segDist = (x: number, z: number, pts: ReadonlyArray<{ x: number; z: number }>) => {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, Math.hypot(x - (a.x + ex * t), z - (a.z + ez * t)));
  }
  return best;
};

describe("ring road", () => {
  for (const [name, make] of [["tiny", tinyRepo], ["medium", mediumRepo], ["large", largeRepo]] as const) {
    it(`closes round the ${name} town, on dry land and clear of every lot`, () => {
      const layout = layoutRepo(make());
      const ring = ringRoad(layout.bounds);
      expect(isClosed(ring.points)).toBe(true);
      const island = planIsland(layout.bounds, 300);
      // Both edges of the road, plus a strip of beach, stay on the island.
      for (const p of ring.points) {
        const len = Math.hypot(p.x, p.z);
        const k = (len + RING_WIDTH / 2 + 3) / len;
        expect(isOnIsland(island, p.x * k, p.z * k)).toBe(true);
      }
      for (const l of layout.lots) expect(segDist(l.x, l.z, ring.points)).toBeGreaterThan(RING_WIDTH / 2);
    });
  }

  it("leaves no street dead-ending at the town's edge: each is carried on to the ring", () => {
    const layout = layoutRepo(mediumRepo());
    const ring = ringRoad(layout.bounds);
    const hw = layout.bounds.width / 2;
    const hd = layout.bounds.depth / 2;
    let edgeEnds = 0;
    for (const r of townStreets(layout)) {
      if (r.id === ring.id || r.kind !== "street") continue;
      for (const [e, p] of [[r.points[0], r.points[1]], [r.points[r.points.length - 1], r.points[r.points.length - 2]]] as const) {
        const outward = (Math.abs(e.x) > hw - 9 && Math.sign(e.x - p.x) === Math.sign(e.x)) || (Math.abs(e.z) > hd - 9 && Math.sign(e.z - p.z) === Math.sign(e.z));
        if (!outward) continue;
        edgeEnds++;
        expect(segDist(e.x, e.z, ring.points)).toBeLessThan(0.5);
      }
    }
    expect(edgeEnds).toBeGreaterThan(0);
  });

  it("is one drivable loop: a vehicle goes round and round without turning back", () => {
    const layout = layoutRepo(mediumRepo());
    const ring = ringRoad(layout.bounds);
    const routes = planRoutes([{ id: ring.id, points: ring.points, width: ring.width }], () => false);
    expect(routes).toHaveLength(1);
    expect(isLoop(routes[0])).toBe(true);
    const world = buildWorld(routes);
    const l = activate({ id: "r", kind: "bicycle", route: 0, s0: 5, dir: 1, speed: 6, colorway: 0, seed: 1 }, world, 0);
    let odo = 0;
    let last = { x: l.x, z: l.z };
    for (let i = 0; i < 30 * 600 && odo < routes[0].length * 1.3; i++) {
      step(l, 1 / 30, { world, others: [], walkers: [] });
      expect(l.dir).toBe(1);
      expect(l.uturn).toBe(-1);
      odo += Math.hypot(l.x - last.x, l.z - last.z);
      last = { x: l.x, z: l.z };
    }
    expect(odo).toBeGreaterThan(routes[0].length * 1.2);
  });
});

describe("two-way traffic", () => {
  const routes = planRoutes([{ id: "r", points: [{ x: 0, z: 0 }, { x: 0, z: 120 }], width: 14 }], () => false);
  const world = buildWorld(routes);
  const spec = { id: "v", kind: "bicycle" as const, route: 0, s0: 60, dir: 1 as const, speed: 6, colorway: 0, seed: 1 };

  it("keeps right: vehicles going opposite ways are on opposite sides of the centre line", () => {
    const up = activate(spec, world, 0);
    const down = activate({ ...spec, id: "w", dir: -1 }, world, 0);
    // Travelling +z, right of travel is -x; travelling -z it is +x.
    expect(up.x).toBeLessThan(-1);
    expect(down.x).toBeGreaterThan(1);
  });

  it("makes a smooth U-turn at a dead end and comes back in the other lane", () => {
    const l: Live = activate({ ...spec, s0: 100 }, world, 0);
    let prev = { x: l.x, z: l.z, h: l.heading };
    let turned = false;
    for (let i = 0; i < 30 * 25; i++) {
      step(l, 1 / 30, { world, others: [], walkers: [] });
      if (l.uturn >= 0) turned = true;
      // No teleports and no spin on the spot.
      expect(Math.hypot(l.x - prev.x, l.z - prev.z)).toBeLessThan(0.5);
      expect(Math.abs(Math.atan2(Math.sin(l.heading - prev.h), Math.cos(l.heading - prev.h)))).toBeLessThan(0.35);
      prev = { x: l.x, z: l.z, h: l.heading };
    }
    expect(turned).toBe(true);
    expect(l.dir).toBe(-1);
    expect(l.x).toBeGreaterThan(1);
  });
});

describe("tint materials", () => {
  it("compile a separate program per variant, so the walking legs are not lost to another variant's shader", () => {
    const keys = [createTintMaterial(false), createTintMaterial(false, false, true), createTintMaterial(false, false, "quad"), createTintMaterial(true, true), createTintMaterial(false, true, false, "near"), createTintMaterial(false, true, false, "far")].map((m) => m.customProgramCacheKey());
    expect(new Set(keys).size).toBe(keys.length);
  });
});
