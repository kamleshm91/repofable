import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { planDecor } from "@/world/decor";
import { buildCollision, resolveMove } from "@/world/stream/collision";
import { buildingFootprints, decorFootprints } from "@/world/walk/footprints";
import { allProps, propKeepOut } from "@/world/walk/propPlan";
import { PLAYER_SCALE } from "@/world/walk/state";
import { largeRepo } from "../fixtures/repos";

const layout = layoutRepo(largeRepo());
const RADIUS = 0.3 * PLAYER_SCALE;

describe("collision matches what is drawn", () => {
  it("blocks no more than the drawn size of a fence, well, stall and fountain", () => {
    const items = planDecor(layout, 6000);
    for (const fp of decorFootprints(items.filter((i) => i.piece === "fence" || i.piece === "well" || i.piece === "fountain"))) expect(fp.hw).toBeLessThanOrEqual(0.5 * 5.5 + 1e-6);
    for (const it of items.filter((i) => i.piece === "fence")) expect(decorFootprints([it])[0].hw).toBeLessThanOrEqual(it.scale[0] / 2 + 1e-6);
    for (const it of items.filter((i) => i.piece === "well")) expect(decorFootprints([it])[0].hw).toBeLessThan(it.scale[0] / 2);
  });
  it("blocks a house by its walls, not by its whole lot", () => {
    const houses = buildingFootprints(layout.lots);
    expect(houses.length).toBe(layout.lots.length);
    let smaller = 0;
    layout.lots.forEach((l, i) => {
      if (houses[i].hw < l.width / 2 - 0.2 || houses[i].hd < l.length / 2 - 0.2) smaller++;
    });
    // A house never shrinks below the walkable minimum scale, so a few outgrow a tiny lot; the rest are smaller than their lot (the garden is walkable).
    expect(smaller).toBeGreaterThan(layout.lots.length * 0.3);
  });
  it("lets the courier slide along a wall instead of sticking to it", () => {
    const houses = buildingFootprints(layout.lots);
    const world = buildCollision(layout, [], houses);
    const h = houses[0];
    // Stand just outside the +x wall (in the house's frame) and walk diagonally into it: the along-wall part of the move must survive.
    const c = Math.cos(h.rotationY);
    const s = Math.sin(h.rotationY);
    const lx = h.hw + RADIUS + 0.05;
    const x0 = h.x + lx * c;
    const z0 = h.z - lx * s;
    const dxL = -0.3;
    const dzL = 0.3;
    const r = resolveMove(world, null, x0, z0, dxL * c + dzL * s, -dxL * s + dzL * c, RADIUS);
    const along = (r.x - x0) * s + (r.z - z0) * c;
    expect(along).toBeGreaterThan(0.2);
  });
});

describe("placement keeps clear of what is drawn", () => {
  it("reports a prop's disc as occupied", () => {
    const props = allProps(layout, 3000);
    expect(props.length).toBeGreaterThan(50);
    const keep = propKeepOut(props);
    const tree = props.find((p) => p.asset.startsWith("tree-oak"));
    expect(tree).toBeDefined();
    expect(keep(tree!.x, tree!.z, 1)).toBe(true);
    expect(keep(1e6, 1e6, 1)).toBe(false);
  });
});
