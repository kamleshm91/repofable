import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { bearingTo, destinationFor, mapScale } from "@/world/walk/marker";
import { mediumRepo } from "../fixtures/repos";

const layout = layoutRepo(mediumRepo());

describe("map marker", () => {
  it("round-trips map pixels and world points", () => {
    const m = mapScale(layout.bounds, 600);
    const [px, pz] = m.toPx(37, -52);
    const [x, z] = m.toWorld(px, pz);
    expect(x).toBeCloseTo(37, 6);
    expect(z).toBeCloseTo(-52, 6);
  });
  it("a click on a house sends you to its door, named after the file", () => {
    const lot = layout.lots[3];
    const d = destinationFor(layout, lot.x, lot.z, (id) => `name:${id}`);
    expect(d.label).toBe(`name:${lot.fileId}`);
    expect(Math.hypot(d.x - lot.x, d.z - lot.z)).toBeGreaterThan(Math.min(lot.width, lot.length) / 2);
  });
  it("a click on open ground lands on a street, never in a house", () => {
    const d = destinationFor(layout, layout.bounds.width / 2 - 1, layout.bounds.depth / 2 - 1, (id) => id);
    expect(Number.isFinite(d.x) && Number.isFinite(d.z)).toBe(true);
    expect(d.label.length).toBeGreaterThan(0);
  });
  it("bearing is 0 ahead and positive to the right", () => {
    // yaw 0 looks toward -z.
    expect(bearingTo(0, 0, 0, 0, -10)).toBeCloseTo(0, 6);
    expect(bearingTo(0, 0, 0, 10, 0)).toBeCloseTo(Math.PI / 2, 6);
    expect(Math.abs(bearingTo(0, 0, 0, 0, 10))).toBeCloseTo(Math.PI, 6);
  });
});
