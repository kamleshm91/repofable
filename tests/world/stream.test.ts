import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { planIsland } from "@/world/island";
import { CHUNK_SIZE, buildChunkIndex, chunkCoord, chunkKey } from "@/world/stream/chunkIndex";
import { buildCollision, pushOut, resolveMove, type Footprint } from "@/world/stream/collision";
import { DEFAULT_RINGS, StreamPlanner, chunkDistance, levelFor } from "@/world/stream/rings";
import { TimeSlicer } from "@/world/stream/scheduler";
import { largeRepo, mediumRepo, smallRepo } from "../fixtures/repos";

describe("chunk index", () => {
  it("puts every lot, decor item and landmark in exactly one chunk, the one holding its centre", () => {
    const layout = layoutRepo(mediumRepo());
    const index = buildChunkIndex(layout);
    const count = (pick: (c: { lots: number[]; decor: number[]; landmarks: number[] }) => number[]) =>
      [...index.cells.values()].reduce((n, c) => n + pick(c).length, 0);
    expect(count((c) => c.lots)).toBe(layout.lots.length);
    expect(count((c) => c.decor)).toBe(layout.decor.length);
    expect(count((c) => c.landmarks)).toBe(layout.landmarks.length);
    for (const c of index.cells.values()) {
      for (const i of c.lots) {
        expect(chunkCoord(layout.lots[i].x)).toBe(c.cx);
        expect(chunkCoord(layout.lots[i].z)).toBe(c.cz);
      }
    }
  });

  it("lists every road in each chunk it passes through", () => {
    const layout = layoutRepo(mediumRepo());
    const index = buildChunkIndex(layout);
    layout.roads.forEach((r, i) => {
      const a = r.points[0];
      const c = index.get(chunkCoord(a.x), chunkCoord(a.z));
      expect(c?.roads).toContain(i);
    });
  });

  it("is deterministic", () => {
    const a = buildChunkIndex(layoutRepo(mediumRepo()));
    const b = buildChunkIndex(layoutRepo(mediumRepo()));
    expect([...a.cells.keys()]).toEqual([...b.cells.keys()]);
  });

  it("keys are unique across negative coordinates", () => {
    const keys = new Set<number>();
    for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) keys.add(chunkKey(x, z));
    expect(keys.size).toBe(121);
  });
});

describe("rings", () => {
  it("measures distance to the chunk square, zero inside", () => {
    expect(chunkDistance(0, 0, 10, 10)).toBe(0);
    expect(chunkDistance(1, 0, 10, 10)).toBe(CHUNK_SIZE - 10);
    expect(chunkDistance(-1, 0, 10, 10)).toBe(10);
  });

  it("does not flicker on a border (hysteresis)", () => {
    const cfg = DEFAULT_RINGS;
    // Just inside the near edge, then wobbling around it: the level must not change inside the margin.
    expect(levelFor(cfg.near - cfg.hysteresis - 1, 1, cfg)).toBe(0);
    expect(levelFor(cfg.near - 1, 1, cfg)).toBe(1);
    expect(levelFor(cfg.near + 1, 0, cfg)).toBe(0);
    expect(levelFor(cfg.near + cfg.hysteresis + 1, 0, cfg)).toBe(1);
    expect(levelFor(cfg.far + 1, 2, cfg)).toBe(2);
    expect(levelFor(cfg.far + cfg.hysteresis + 1, 2, cfg)).toBeNull();
    expect(levelFor(cfg.far + 1, null, cfg)).toBeNull();
  });

  it("loads closest first, reports only changes, and an unmoved player changes nothing", () => {
    const layout = layoutRepo(largeRepo());
    const index = buildChunkIndex(layout);
    const planner = new StreamPlanner(index);
    const first = planner.update(0, 0);
    expect(first.length).toBeGreaterThan(0);
    for (let i = 1; i < first.length; i++) expect(first[i].distance).toBeGreaterThanOrEqual(first[i - 1].distance);
    expect(planner.update(0, 0)).toEqual([]);
  });

  it("keeps the loaded chunk count bounded while crossing a 3,000-file town", () => {
    const layout = layoutRepo(largeRepo());
    const index = buildChunkIndex(layout);
    const planner = new StreamPlanner(index);
    const half = layout.bounds.width / 2;
    let peak = 0;
    const cap = ((Math.ceil((DEFAULT_RINGS.far + DEFAULT_RINGS.hysteresis) / CHUNK_SIZE) + 1) * 2 + 1) ** 2;
    for (let x = -half; x <= half; x += 8) {
      planner.update(x, 0, 8, 0);
      peak = Math.max(peak, planner.loaded.size);
    }
    expect(peak).toBeLessThanOrEqual(cap);
    expect(index.cells.size).toBeGreaterThan(peak); // the town really is bigger than what is loaded
  });

  it("walking ahead loads chunks before the player reaches them", () => {
    const layout = layoutRepo(largeRepo());
    const index = buildChunkIndex(layout);
    const a = new StreamPlanner(index);
    const b = new StreamPlanner(index);
    a.update(0, 0, 0, 0);
    b.update(0, 0, 20, 0);
    expect(b.loaded.size).toBeGreaterThanOrEqual(a.loaded.size);
  });
});

describe("time-sliced scheduler", () => {
  it("runs by priority, replaces a job with the same id, and stops at the budget", () => {
    let t = 0;
    const s = new TimeSlicer(() => t);
    const log: string[] = [];
    s.enqueue({ id: "a", priority: 2, run: () => { log.push("a"); t += 2; } });
    s.enqueue({ id: "b", priority: 1, run: () => { log.push("b"); t += 2; } });
    s.enqueue({ id: "c", priority: 3, run: () => { log.push("c"); t += 2; } });
    s.enqueue({ id: "a", priority: 0, run: () => { log.push("a2"); t += 2; } });
    const r = s.runFrame(3);
    expect(log).toEqual(["a2", "b"]);
    expect(r.ran).toBe(2);
    expect(s.pending).toBe(2 - 1); // c remains; the replaced "a" is gone
    s.runFrame(100);
    expect(log).toEqual(["a2", "b", "c"]);
  });

  it("always makes progress even if one job exceeds the budget", () => {
    let t = 0;
    const s = new TimeSlicer(() => t);
    s.enqueue({ id: 1, priority: 0, run: () => { t += 50; } });
    expect(s.runFrame(1).ran).toBe(1);
  });
});

describe("collision", () => {
  const box: Footprint = { x: 0, z: 0, hw: 2, hd: 1, rotationY: 0, kind: "building" };

  it("pushes a circle out of a rectangle, from outside and from inside", () => {
    const out = pushOut(box, 2.2, 0, 0.5)!;
    expect(out.x).toBeCloseTo(2.5, 6);
    expect(pushOut(box, 5, 0, 0.5)).toBeNull();
    const inside = pushOut(box, 1.5, 0, 0.5)!;
    expect(inside.x).toBeGreaterThanOrEqual(2.5 - 1e-9);
  });

  it("respects rotation", () => {
    const rot: Footprint = { ...box, rotationY: Math.PI / 2 };
    // Rotated a quarter turn, the long side runs along z, so x = 1.2 is just outside the (now hd-wide) face.
    expect(pushOut(rot, 1.2, 0, 0.5)).not.toBeNull();
    expect(pushOut(rot, 1.6, 0, 0.5)).toBeNull();
  });

  it("slides along a wall instead of sticking", () => {
    const layout = layoutRepo(smallRepo());
    const world = buildCollision(layout);
    const lot = layout.lots[0];
    // Walk from the west towards the lot's centre line; the player must never end inside the footprint.
    let x = lot.x - lot.width - 3;
    let z = lot.z;
    for (let i = 0; i < 60; i++) {
      const r = resolveMove(world, null, x, z, 0.3, 0.05, 0.4);
      x = r.x;
      z = r.z;
      expect(world.near(x, z, 0.4).every((f) => pushOut(f, x, z, 0.4 - 1e-6) === null)).toBe(true);
    }
  });

  it("keeps the player on the island and slides along the shore", () => {
    const layout = layoutRepo(smallRepo());
    const island = planIsland(layout.bounds, 100);
    const world = buildCollision({ ...layout, lots: [], decor: [], landmarks: [] });
    const hw = island.width / 2;
    const r = resolveMove(world, island, hw - 0.5, 0, 5, 0, 0.4);
    expect(r.blocked).toBe(true);
    expect(r.x).toBeLessThanOrEqual(hw);
    const slide = resolveMove(world, island, hw - 0.5, 0, 5, 0.5, 0.4);
    expect(slide.z).toBeGreaterThan(0);
  });

  it("finds footprints near a point through the spatial hash", () => {
    const layout = layoutRepo(mediumRepo());
    const world = buildCollision(layout);
    const lot = layout.lots[5];
    expect(world.near(lot.x, lot.z, 1).length).toBeGreaterThan(0);
  });
});
