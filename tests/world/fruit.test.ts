import { beforeEach, describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { BANANA_REGROW, COCONUTS_PER_PALM, FRUIT_PER_TREE, REGROW_TIME, RIPEN, growthOf, indexFruit, nearestFruit, orchard, pickFruit } from "@/world/fruit";
import { isOnIsland, planIsland } from "@/world/island";
import { RING_WIDTH, townStreets } from "@/world/streetNetwork";
import { PICK_REACH, PICK_TOP } from "@/world/walk/interactions";
import { beachFootprints, planBeach } from "@/world/walk/beachPlan";
import { beachInner, insideRounded } from "@/world/beach";
import { allProps } from "@/world/walk/propPlan";
import { planVendors } from "@/world/walk/vendorPlan";
import { largeRepo, mediumRepo } from "../fixtures/repos";

const segDist = (x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) => {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - a.x - ex * t, z - a.z - ez * t);
};

// D-118: fruit trees in the yards and lawns, banana plants on the beach; fruit can be picked and grows back.
describe("fruit", () => {
  beforeEach(() => {
    orchard.picked.clear();
    orchard.basket = 0;
  });

  for (const [name, repo] of [["medium", mediumRepo], ["large", largeRepo]] as const) {
    const layout = layoutRepo(repo());
    const props = allProps(layout, 3000);
    const beach = planBeach(layout, 3000);
    const bananas = beach.filter((b) => b.asset === "tree-banana");

    it(`${name}: fruit trees bear fruit a passer-by can reach, the same crop every time`, () => {
      const index = indexFruit([...props, ...bananas]);
      const trees = index.trees.filter((t) => t.kind !== "banana" && t.kind !== "coconut");
      expect(trees.length).toBeGreaterThan(0);
      expect(new Set(trees.map((t) => t.kind)).size).toBeGreaterThan(1);
      expect(index.fruit.filter((f) => f.kind !== "banana" && f.kind !== "coconut").length).toBe(trees.length * FRUIT_PER_TREE);
      for (const t of trees) {
        const mine = index.fruit.filter((f) => f.id.startsWith(`${t.id}#`));
        expect(mine.some((f) => f.y <= PICK_TOP)).toBe(true);
        for (const f of mine) expect(f.y).toBeGreaterThan(1);
      }
      expect(indexFruit([...props, ...bananas]).fruit).toEqual(index.fruit);
    });

    it(`${name}: the beach is furnished: palms, parasols, huts and more, on the sand past the road's verge, clear of the stalls`, () => {
      const kinds = new Set(beach.map((b) => b.asset));
      for (const k of ["tree-coconut", "beach-umbrella", "beach-lounger"]) expect(kinds.has(k)).toBe(true);
      expect(kinds.size).toBeGreaterThanOrEqual(5);
      const inner = beachInner(layout.bounds);
      for (const b of beach) expect(insideRounded(inner, b.x, b.z)).toBe(false);
      expect(beachFootprints(beach).length).toBeLessThanOrEqual(beach.length);
      const island = planIsland(layout.bounds, 0);
      const ring = townStreets(layout).find((r) => r.id === "ring-road")!;
      const vendors = planVendors(layout, 3000);
      for (const b of beach) {
        expect(isOnIsland(island, b.x, b.z)).toBe(true);
        const d = Math.min(...ring.points.slice(1).map((q, i) => segDist(b.x, b.z, ring.points[i], q)));
        expect(d).toBeGreaterThan(RING_WIDTH / 2 + 2);
        for (const v of vendors) expect(Math.hypot(v.x - b.x, v.z - b.z)).toBeGreaterThan(7.9);
      }
      expect(planBeach(layout, 3000)).toBe(beach);
      expect(planBeach(layoutRepo(repo()), 3000)).toEqual(beach);
    });
  }

  it("a palm's coconuts hang under its crown, are shaken down from the ground and take longest to grow back", () => {
    const layout = layoutRepo(mediumRepo());
    const index = indexFruit(planBeach(layout, 3000));
    const palms = index.trees.filter((t) => t.kind === "coconut");
    expect(palms.length).toBeGreaterThan(0);
    const nuts = index.fruit.filter((f) => f.kind === "coconut");
    expect(nuts.length).toBe(palms.length * COCONUTS_PER_PALM);
    for (const f of nuts) expect(f.y).toBeGreaterThan(PICK_TOP);
    const p = palms[0];
    const f = nearestFruit(index, p.x, p.z, PICK_REACH, PICK_TOP, 0);
    expect(f?.kind).toBe("coconut");
    expect(pickFruit(f!, 0)).toBe(true);
    expect(growthOf(f!, BANANA_REGROW + 1)).toBeLessThan(1);
  });

  it("a picked fruit is gone, grows back green, ripens, and can be picked again", () => {
    const layout = layoutRepo(mediumRepo());
    const index = indexFruit(allProps(layout, 3000));
    const f = index.fruit.find((x) => x.y <= PICK_TOP)!;
    expect(nearestFruit(index, f.x, f.z, PICK_REACH, PICK_TOP, 0)).not.toBeNull();
    expect(pickFruit(f, 10)).toBe(true);
    expect(orchard.basket).toBe(1);
    expect(pickFruit(f, 11)).toBe(false);
    expect(growthOf(f, 11)).toBe(0);
    expect(growthOf(f, 10 + REGROW_TIME - RIPEN - 1)).toBe(0);
    expect(growthOf(f, 10 + REGROW_TIME - RIPEN / 2)).toBeCloseTo(0.5);
    // While it grows back the courier is offered another fruit, never this one.
    expect(nearestFruit(index, f.x, f.z, PICK_REACH, PICK_TOP, 50)?.id).not.toBe(f.id);
    expect(growthOf(f, 10 + REGROW_TIME)).toBe(1);
    expect(pickFruit(f, 10 + REGROW_TIME)).toBe(true);
    expect(BANANA_REGROW).toBeGreaterThan(REGROW_TIME);
  });
});
