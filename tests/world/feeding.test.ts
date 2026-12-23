import { beforeEach, describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { animalPose, planAnimals } from "@/world/life";
import { FEED_TIME, FULL_TIME, feedClock, feedLabel, feeding, foodFor, hungry, startFeed } from "@/world/walk/feeding";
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

  it("stops the animal's clock while it eats, then runs on FEED_TIME behind", () => {
    const food = foodFor({ species: "dog", color: "#8a6a4a" })!;
    expect(startFeed("a", food, 10, 0, at)).toBe(true);
    const e = feeding.entries.get("a");
    expect(feedClock(e, 10).tau).toBe(10);
    expect(feedClock(e, 12).tau).toBe(10);
    expect(feedClock(e, 12).eating).toBe(true);
    expect(feedClock(e, 10 + FEED_TIME + 3)).toEqual({ tau: 13, eating: false, u: (FEED_TIME + 3) / FEED_TIME });
    expect(feeding.count).toBe(1);
  });

  it("an animal is full for a while: it cannot be fed again until FULL_TIME has passed", () => {
    const food = foodFor({ species: "cat", color: "#3a3a3a" })!;
    startFeed("c", food, 0, 0, at);
    expect(hungry(feeding.entries.get("c"), FULL_TIME - 1)).toBe(false);
    expect(startFeed("c", food, FULL_TIME - 1, 0, at)).toBe(false);
    expect(startFeed("c", food, FULL_TIME, 0, at)).toBe(true);
    // Two meals: its clock is two meals behind.
    expect(feedClock(feeding.entries.get("c"), FULL_TIME + FEED_TIME + 1).tau).toBe(FULL_TIME + FEED_TIME + 1 - 2 * FEED_TIME);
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
    const end = animalPose(a, feedClock(e, t0 + FEED_TIME).tau);
    const after = animalPose(a, feedClock(e, t0 + FEED_TIME + 0.1).tau);
    expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeLessThan(1e-9);
    expect(Math.hypot(after.x - end.x, after.z - end.z)).toBeLessThan(a.speed * 0.1 + 1e-6);
  });
});
