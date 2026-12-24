import { beforeEach, describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { allProps } from "@/world/walk/propPlan";
import { BLOOM_TIME, DRY_TIME, POUR_TIME, bloomOf, indexBeds, nearestBed, startWatering, thirsty, watering } from "@/world/walk/watering";
import { PLAYER_SCALE } from "@/world/walk/state";
import { largeRepo, mediumRepo, smallRepo } from "../fixtures/repos";

// D-110: every flowerbed the town draws can be watered; it blooms, then dries out and can be watered again.
describe("watering the flowers", () => {
  beforeEach(() => {
    watering.entries.clear();
    watering.count = 0;
  });

  it("finds every flowerbed the PropLayer draws, in towns of any size", () => {
    for (const repo of [smallRepo, mediumRepo, largeRepo]) {
      const items = allProps(layoutRepo(repo()), 3000);
      const index = indexBeds(items);
      // Kyaris and the clumps planted out in the square's beds (D-116).
      const beds = items.filter((i) => i.asset === "flowers-a" || i.asset === "flowers-b").length;
      expect(index.beds.length).toBeGreaterThan(0);
      expect(index.beds.length).toBeLessThanOrEqual(beds);
      // From right beside any bed the grid lookup finds a bed at least as near (beds in a ring may touch).
      for (const b of index.beds) {
        const x = b.x + b.r + 0.5;
        const found = nearestBed(index, x, b.z, 1.6 * PLAYER_SCALE, 0);
        expect(found).not.toBeNull();
        expect(Math.hypot(found!.x - x, found!.z - b.z) - found!.r).toBeLessThanOrEqual(0.5 + 1e-9);
      }
    }
  });

  it("only offers a bed within reach of its edge", () => {
    const index = indexBeds([{ asset: "flowers-a", x: 10, z: 10, rotationY: 0, scale: 2, wall: "#fff", roof: "#fff", accent: "#f00" }]);
    const b = index.beds[0];
    expect(nearestBed(index, 10 + b.r + 1, 10, 2, 0)).not.toBeNull();
    expect(nearestBed(index, 10 + b.r + 3, 10, 2, 0)).toBeNull();
  });

  it("blooms after the pour, closes after a while, and wants water again once dry", () => {
    const index = indexBeds([{ asset: "flowers-a", x: 0, z: 0, rotationY: 0, scale: 2, wall: "#fff", roof: "#fff", accent: "#f00" }]);
    const b = index.beds[0];
    expect(startWatering(b, 5, 3, 0)).toBe(true);
    expect(startWatering(b, 6, 3, 0)).toBe(false);
    expect(nearestBed(index, 1, 0, 3, 6)).toBeNull();
    const e = watering.entries.get(b.id)!;
    expect(bloomOf(e, 5.5)).toBe(0);
    expect(bloomOf(e, 5 + POUR_TIME + 2)).toBe(1);
    expect(bloomOf(e, 5 + POUR_TIME + BLOOM_TIME)).toBe(0);
    expect(thirsty(b.id, 5 + DRY_TIME)).toBe(true);
    expect(startWatering(b, 5 + DRY_TIME, 3, 0)).toBe(true);
    expect(watering.count).toBe(2);
  });
});
