import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { planIsland } from "@/world/island";
import { decorFootprints } from "@/world/walk/footprints";
import { MOAT, SEABED, groundHeight, islandDistance, noise2, terrainHeight } from "@/world/walk/terrain";
import { buildCollision, resolveMove } from "@/world/stream/collision";
import { planDecor } from "@/world/decor";
import { mediumRepo } from "../fixtures/repos";

const plan = planIsland({ width: 300, depth: 200 }, 400);

describe("terrain", () => {
  it("is flat on the island, so buildings stand on level pads", () => {
    for (const [x, z] of [[0, 0], [100, 50], [-140, 90], [150, 100]]) expect(terrainHeight(7, plan, x, z)).toBe(0);
  });

  it("is a seabed in the moat and rises into hills beyond it", () => {
    const edge = plan.width / 2;
    expect(terrainHeight(7, plan, edge + 40, 0)).toBeLessThan(-1.4);
    expect(terrainHeight(7, plan, edge + MOAT + 300, 0)).toBeGreaterThan(3);
    expect(terrainHeight(7, plan, edge + MOAT, 0)).toBeCloseTo(SEABED, 5);
  });

  it("is deterministic and changes with the seed", () => {
    const x = plan.width / 2 + MOAT + 200;
    expect(terrainHeight(3, plan, x, 40)).toBe(terrainHeight(3, plan, x, 40));
    expect(terrainHeight(3, plan, x, 40)).not.toBe(terrainHeight(4, plan, x, 40));
    expect(noise2(1, 0.3, 0.7)).toBeGreaterThanOrEqual(0);
    expect(noise2(1, 0.3, 0.7)).toBeLessThanOrEqual(1);
  });

  it("never lifts the walker below the ground, and measures island distance from the rounded edge", () => {
    expect(groundHeight(7, plan, plan.width, 0)).toBeGreaterThanOrEqual(0);
    expect(islandDistance(plan, 0, 0)).toBe(0);
    expect(islandDistance(plan, plan.width / 2 + 10, 0)).toBeCloseTo(10, 5);
  });
});

describe("scenery collision", () => {
  it("makes trees, fences, wells and stalls block the walker, and lets flowerbeds through", () => {
    const layout = layoutRepo(mediumRepo());
    const items = planDecor(layout, 6000);
    const feet = decorFootprints(items);
    expect(feet.length).toBeGreaterThan(0);
    expect(feet.length).toBeLessThanOrEqual(items.length);
    const flowerbeds = items.filter((i) => i.piece === "flowerbed").length;
    expect(feet.length).toBe(items.length - flowerbeds);
  });

  it("slides the walker around a tree instead of through it", () => {
    const layout = layoutRepo(mediumRepo());
    const tree = planDecor(layout, 6000).find((i) => i.piece === "tree_round");
    expect(tree).toBeDefined();
    const world = buildCollision({ ...layout, lots: [], decor: [], landmarks: [] }, decorFootprints([tree!]));
    let x = tree!.x - 6;
    let z = tree!.z + 0.05;
    for (let i = 0; i < 40; i++) {
      const r = resolveMove(world, null, x, z, 0.3, 0, 0.9);
      x = r.x;
      z = r.z;
    }
    expect(Math.hypot(x - tree!.x, z - tree!.z)).toBeGreaterThanOrEqual(0.9 * 0.99);
  });
});
