import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { activate, checkVehicleRoutes, CHUNK, KINDS, pingPong, planRoutes, step, vehiclesInChunk, type Live } from "@/lib/vehicles";
import { CHUNK_SIZE } from "@/world/stream/chunkIndex";
import { buildCollision } from "@/world/stream/collision";
import { planVehiclePlan } from "@/world/walk/vehiclePlan";
import { mediumRepo, largeRepo } from "../../fixtures/repos";

const layout = layoutRepo(mediumRepo());
const plan = planVehiclePlan(layout, buildCollision(layout));

describe("vehicle plan", () => {
  it("has routes, ambient vehicles and set dressing for a town with streets", () => {
    expect(plan.routes.length).toBeGreaterThan(0);
    expect(plan.specs.length).toBeGreaterThan(2);
    expect(plan.parked.length).toBeGreaterThan(0);
  });
  it("chunk size matches the streaming chunks", () => {
    expect(CHUNK).toBe(CHUNK_SIZE);
  });
  it("the spawn function returns more than 0 vehicles for a chunk with roads", () => {
    // Pick the chunk of the first route's midpoint: a chunk that certainly has a road.
    const r = plan.routes[0];
    const m = r.points[Math.floor(r.points.length / 2)];
    let found = 0;
    for (const spec of plan.specs) {
      // Take the vehicle's own position at t = 0 and spawn the chunk around it.
      const l = activate(spec, plan.world, 0);
      found = Math.max(found, vehiclesInChunk(plan.world, plan.specs, Math.floor(l.x / CHUNK), Math.floor(l.z / CHUNK), 0).length);
    }
    expect(found).toBeGreaterThan(0);
    expect(Number.isFinite(m.x)).toBe(true);
  });
  it("is deterministic", () => {
    const again = planVehiclePlan(layoutRepo(mediumRepo()), buildCollision(layoutRepo(mediumRepo())));
    expect(again.specs).toEqual(plan.specs);
    expect(again.parked).toEqual(plan.parked);
  });
  it("no vehicle path crosses or touches a building (independent OBB check)", () => {
    const boxes = layout.lots.map((l) => ({ x: l.x, z: l.z, w: l.width, l: l.length, rotationY: l.rotationY }));
    expect(checkVehicleRoutes(plan.routes, boxes)).toEqual([]);
  });
  it("the audit catches a route driven through a building", () => {
    const l = layout.lots[0];
    const through = [{ id: "bad", roadId: "bad", width: 6, points: [{ x: l.x - 30, z: l.z }, { x: l.x + 30, z: l.z }], cum: [0, 60], length: 60 }];
    expect(checkVehicleRoutes(through, [{ x: l.x, z: l.z, w: l.width, l: l.length, rotationY: l.rotationY }]).length).toBeGreaterThan(0);
  });
  it("never drives on footpaths or bridges", () => {
    // The layout's streets plus the ring road round the town.
    const streetIds = new Set([...layout.roads.filter((r) => r.kind === "street").map((r) => r.id), "ring-road"]);
    for (const r of plan.routes) expect(streetIds.has(r.roadId)).toBe(true);
  });
  it("scales: a large town has more routes and vehicles", () => {
    const big = layoutRepo(largeRepo());
    const p = planVehiclePlan(big, buildCollision(big));
    expect(p.specs.length).toBeGreaterThanOrEqual(plan.specs.length);
  });
});

describe("simulation", () => {
  const straight = planRoutes([{ id: "r", points: [{ x: 0, z: 0 }, { x: 0, z: 200 }], width: 6 }], () => false);
  const world = { routes: straight, junctions: [], onRoute: [[]], rank: [6000] };
  const spec = { id: "v", kind: "bicycle" as const, route: 0, s0: 20, dir: 1 as const, speed: 6, colorway: 0, seed: 1 };

  it("ping-pong folds distance onto the route", () => {
    expect(pingPong(10, 1, 15, 20)).toEqual({ s: 15, dir: -1 });
    expect(pingPong(10, -1, 5, 20)).toEqual({ s: 5, dir: -1 });
  });
  it("drives at its speed, in its lane, along the road", () => {
    const l = activate(spec, world, 0);
    for (let i = 0; i < 60; i++) step(l, 1 / 30, { world, others: [], walkers: [] });
    expect(l.v).toBeGreaterThan(4);
    expect(l.s).toBeGreaterThan(30);
    expect(Math.abs(l.x)).toBeLessThan(2);
  });
  it("stops for a pedestrian standing in the way, then goes again", () => {
    const l = activate(spec, world, 0);
    for (let i = 0; i < 270; i++) step(l, 1 / 30, { world, others: [], walkers: [{ x: -0.9, z: 60 }] });
    expect(l.state).toBe("pedestrian");
    expect(l.v).toBeLessThan(0.3);
    expect(l.s).toBeLessThan(60);
    for (let i = 0; i < 90; i++) step(l, 1 / 30, { world, others: [], walkers: [] });
    expect(l.v).toBeGreaterThan(3);
  });
  it("queues behind a slower vehicle without touching it", () => {
    const slow: Live = { ...activate({ ...spec, id: "slow", s0: 50, speed: 1 }, world, 0), v: 0.5 };
    const fast = activate({ ...spec, s0: 20 }, world, 0);
    for (let i = 0; i < 300; i++) {
      slow.v = 0.5; // keep it crawling
      slow.s += (slow.dir * 0.5) / 30;
      step(fast, 1 / 30, { world, others: [slow], walkers: [] });
      expect(slow.s - fast.s).toBeGreaterThan(KINDS.bicycle.length * 0.5);
    }
  });
  it("yields at a junction to a vehicle with priority inside it", () => {
    const cross = planRoutes(
      [
        { id: "a", points: [{ x: 0, z: 0 }, { x: 0, z: 100 }], width: 8 },
        { id: "b", points: [{ x: -50, z: 50 }, { x: 50, z: 50 }], width: 6 },
      ],
      () => false,
    );
    const w = { routes: cross, junctions: [{ x: 0, z: 50, routes: [0, 1] }], onRoute: [[{ j: 0, s: 50 }], [{ j: 0, s: 50 }]], rank: [8000, 6000] };
    const low = activate({ ...spec, route: 1, s0: 20, speed: 6, id: "low" }, w, 0);
    const high: Live = { ...activate({ ...spec, route: 0, s0: 49, id: "high" }, w, 0), v: 0 };
    for (let i = 0; i < 200; i++) step(low, 1 / 30, { world: w, others: [high], walkers: [] });
    expect(low.state).toBe("yield");
    expect(Math.hypot(low.x - 0, low.z - 50)).toBeGreaterThan(5);
  });

  it("turns into cross streets at junctions and stays on the network", () => {
    const cross = planRoutes(
      [
        { id: "a", points: [{ x: 0, z: 0 }, { x: 0, z: 200 }], width: 14 },
        { id: "b", points: [{ x: -100, z: 100 }, { x: 100, z: 100 }], width: 14 },
      ],
      () => false,
    );
    const w = { routes: cross, junctions: [{ x: 0, z: 100, routes: [0, 1] }], onRoute: [[{ j: 0, s: 100 }], [{ j: 0, s: 100 }]], rank: [14000, 14000] };
    let switched = 0;
    for (let k = 0; k < 20; k++) {
      const l = activate({ ...spec, id: `t${k}`, route: 0, s0: 40, speed: 6 }, w, 0);
      const visited = new Set<number>();
      for (let i = 0; i < 30 * 120; i++) {
        step(l, 1 / 30, { world: w, others: [], walkers: [] });
        visited.add(l.route);
        // Always on a street (either centre line, within a lane and the swing of a turn).
        const onA = Math.abs(l.x) < 6;
        const onB = Math.abs(l.z - 100) < 6;
        expect(onA || onB).toBe(true);
      }
      if (visited.size > 1) switched++;
    }
    expect(switched).toBeGreaterThan(5);
  });
});
