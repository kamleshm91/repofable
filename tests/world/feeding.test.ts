import { beforeEach, describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { animalPose, planAnimals } from "@/world/life";
import { FEED_TIME, FOLLOW_TIME, FULL_TIME, LOSE_DIST, feedClock, feedLabel, feeding, foodFor, freeSlot, hungry, startFeed, startOuting, stepOuting, trailPoint, trailPush } from "@/world/walk/feeding";
import { PLAYER_SCALE } from "@/world/walk/state";
import { mediumRepo } from "../fixtures/repos";

// D-106: feeding an animal pauses its own clock while it eats, then it walks on from where it stood.
describe("feeding the animals", () => {
  beforeEach(() => {
    feeding.entries.clear();
    feeding.count = 0;
  });
  const at = { x: 0, z: 0, size: 2.4 };

  it("names each animal and its food; townspeople are not fed", () => {
    expect(feedLabel(foodFor({ species: "sheep", color: "#ffffff" })!)).toBe("Feed the sheep some hay");
    expect(foodFor({ species: "sheep", color: "#d9b38c" })!.animal).toBe("goat");
    expect(feedLabel(foodFor({ species: "chicken", color: "#f4efe4" })!)).toBe("Feed the hen some grain");
    expect(feedLabel(foodFor({ species: "dog", color: "#8a6a4a" })!)).toBe("Feed the dog a biscuit");
    expect(feedLabel(foodFor({ species: "cat", color: "#3a3a3a" })!)).toBe("Feed the cat a fish");
    expect(foodFor({ species: "cow", color: "#000" })!.what).toBe("some hay");
    expect(foodFor({ species: "villager-a", color: "#fff" })).toBeNull();
  });

  it("stops the animal's clock while it eats and while it is away, then runs on behind by the outing", () => {
    const food = foodFor({ species: "dog", color: "#8a6a4a" })!;
    expect(startFeed("a", food, 10, 0, at)).toBe(true);
    const e = feeding.entries.get("a");
    expect(feedClock(e, 10).tau).toBe(10);
    expect(feedClock(e, 12).tau).toBe(10);
    expect(feedClock(e, 12).eating).toBe(true);
    // Away with the courier: still held.
    expect(feedClock(e, 10 + FEED_TIME + 3).tau).toBe(10);
    expect(feedClock(e, 10 + FEED_TIME + 3).eating).toBe(false);
    // Home 30 s after the meal began: its clock runs again from there, 30 s behind.
    e!.end = 40;
    expect(feedClock(e, 45).tau).toBe(15);
    expect(feeding.count).toBe(1);
  });

  it("an animal is full while it is away and for FULL_TIME after it is home", () => {
    const food = foodFor({ species: "cat", color: "#3a3a3a" })!;
    startFeed("c", food, 0, 0, at);
    expect(hungry(feeding.entries.get("c"), 500)).toBe(false);
    feeding.entries.get("c")!.end = 50;
    expect(startFeed("c", food, 50 + FULL_TIME - 1, 0, at)).toBe(false);
    expect(startFeed("c", food, 50 + FULL_TIME, 0, at)).toBe(true);
    // The second meal holds its clock on top of the 50 s of the first outing.
    expect(feedClock(feeding.entries.get("c"), 50 + FULL_TIME + 1).tau).toBe(50 + FULL_TIME - 50);
  });

  it("a fed animal stands still while eating and walks on from that very spot, with no jump", () => {
    const layout = layoutRepo(mediumRepo());
    const a = planAnimals(layout, 4, { roam: true })[0];
    const food = foodFor(a)!;
    const t0 = 20;
    startFeed(a.id, food, t0, 0, at);
    const e = feeding.entries.get(a.id);
    const start = animalPose(a, feedClock(e, t0).tau);
    const during = animalPose(a, feedClock(e, t0 + FEED_TIME / 2).tau);
    expect(Math.hypot(during.x - start.x, during.z - start.z)).toBeLessThan(1e-9);
    // Back home at t0 + 30: it walks on from the spot where it ate.
    e!.end = t0 + 30;
    const end = animalPose(a, feedClock(e, t0 + 30).tau);
    const after = animalPose(a, feedClock(e, t0 + 30.1).tau);
    expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeLessThan(1e-9);
    expect(Math.hypot(after.x - end.x, after.z - end.z)).toBeLessThan(a.speed * 0.1 + 1e-6);
  });

  const S = PLAYER_SCALE;
  const run = (n: number, f: (i: number) => void) => {
    for (let i = 0; i < n; i++) f(i);
  };

  it("the courier's trail keeps a step apart and starts again after a jump; points along it are measured back from the courier", () => {
    const trail: number[] = [];
    run(100, (i) => trailPush(trail, i * 0.1 * S, 0));
    // 0 to 9.9 S in 0.1 S moves: a crumb at least every 0.8 S, so at 0, 0.8 … 8.8 (float steps land some a tenth late).
    expect(trail.length / 2).toBe(12);
    const p = trailPoint(trail, 10 * S, 0, 3 * S);
    expect(p.x).toBeCloseTo(7 * S);
    expect(p.dx).toBeCloseTo(1);
    // Round a corner: 2 S up, then the point 3 S back is 1 S along the first leg.
    const corner = [0, 0, 5 * S, 0];
    const q = trailPoint(corner, 5 * S, 2 * S, 3 * S);
    expect(q.x).toBeCloseTo(4 * S);
    expect(q.z).toBeCloseTo(0);
    trailPush(trail, 500 * S, 0);
    expect(trail).toEqual([500 * S, 0]);
  });

  it("a fed animal follows the courier around a corner in their footsteps, then walks back to where it ate", () => {
    const food = foodFor({ species: "dog", color: "#8a6a4a" })!;
    startFeed("d", food, 0, 0, at);
    const e = feeding.entries.get("d")!;
    const home = { x: 0, z: 0 };
    const o = startOuting(e, 0, 0, freeSlot(feeding.entries.values()));
    expect(o.slot).toBe(0);
    const trail: number[] = [];
    const head = { x: 0, z: 0 };
    let t = FEED_TIME;
    const dt = 1 / 30;
    let worst = 0;
    // The courier walks 20 S east, then 20 S north, at walking pace (1.9 S/s).
    run(Math.ceil((40 * S) / (1.9 * S * dt)), () => {
      const d = Math.min((t - FEED_TIME) * 1.9 * S, 40 * S);
      head.x = Math.min(d, 20 * S);
      head.z = Math.max(d - 20 * S, 0);
      trailPush(trail, head.x, head.z);
      expect(stepOuting(o, home, head, trail, t, dt)).toBe(false);
      // It never cuts the corner: it stays on the two legs of the walk (y = 0 or x = 20 S), within a step.
      worst = Math.max(worst, Math.min(Math.abs(o.z), Math.abs(o.x - 20 * S)));
      t += dt;
    });
    expect(worst).toBeLessThan(0.5 * S);
    expect(Math.hypot(head.x - o.x, head.z - o.z)).toBeLessThan(2.5 * S);
    expect(o.phase).toBe("follow");
    // Time up: it goes home, and gets there.
    t = FEED_TIME + FOLLOW_TIME;
    let done = false;
    run(3000, () => {
      if (!done) done = stepOuting(o, home, head, trail, t, dt);
      t += dt;
    });
    expect(done).toBe(true);
    expect(Math.hypot(o.x, o.z)).toBeLessThan(0.2 * S);
  });

  it("several followers line up in their own places; riding off far enough sends them home", () => {
    const food = foodFor({ species: "sheep", color: "#ffffff" })!;
    const outs = ["a", "b", "c"].map((id) => {
      startFeed(id, food, 0, 0, at);
      return startOuting(feeding.entries.get(id)!, 0, 0, freeSlot(feeding.entries.values()));
    });
    expect(outs.map((o) => o.slot)).toEqual([0, 1, 2]);
    const trail = [-20 * S, 0];
    const head = { x: 0, z: 0 };
    run(600, () => outs.forEach((o) => stepOuting(o, { x: 0, z: 0 }, head, trail, FEED_TIME + 1, 1 / 30)));
    const dists = outs.map((o) => Math.hypot(o.x, o.z));
    expect(dists[0]).toBeLessThan(dists[1]);
    expect(dists[1]).toBeLessThan(dists[2]);
    // Two followers side by side never stand on the same spot.
    expect(Math.hypot(outs[1].x - outs[2].x, outs[1].z - outs[2].z)).toBeGreaterThan(0.5 * S);
    stepOuting(outs[0], { x: 0, z: 0 }, { x: LOSE_DIST + 10 * S, z: 0 }, trail, FEED_TIME + 2, 1 / 30);
    expect(outs[0].phase).toBe("home");
  });
});
