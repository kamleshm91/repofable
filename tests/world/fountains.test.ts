import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { planMonuments } from "@/world/monumentPlan";
import { MONUMENT_FOUNTAIN, planFountains } from "@/world/walk/fountains";
import { allProps } from "@/world/walk/propPlan";
import { largeRepo, mediumRepo } from "../fixtures/repos";

// D-112: every fountain in the town runs: the kit's (each square's) and the crossroads monuments'.
describe("running fountains", () => {
  it("finds a fountain in every square and at every fountain monument, its water stepping down from spout to bowl to basin", () => {
    for (const make of [mediumRepo, largeRepo]) {
      const layout = layoutRepo(make());
      const props = allProps(layout, 3000);
      const monuments = planMonuments(layout, 3000);
      const spots = planFountains(props, monuments);
      expect(spots.length).toBe(props.filter((p) => p.asset === "fountain").length + monuments.filter((m) => m.kind === "fountain").length);
      expect(spots.length).toBeGreaterThanOrEqual(layout.landmarks.filter((l) => l.kind === "square").length);
      for (const f of spots) {
        expect(f.spoutY).toBeGreaterThan(f.bowlY);
        expect(f.bowlY).toBeGreaterThan(f.basinY);
        expect(f.basinR).toBeGreaterThan(f.bowlR);
        expect(f.jet).toBeGreaterThan(0);
      }
    }
  });

  it("sizes a kit fountain by its prop scale and a monument's by its model", () => {
    const [kit, mon] = planFountains([{ asset: "fountain", x: 1, z: 2, rotationY: 0, scale: 2, wall: "#fff", roof: "#fff", accent: "#fff" }], [{ kind: "fountain", x: 5, z: 6 }]);
    expect(kit).toMatchObject({ x: 1, z: 2, spoutY: 3.1, bowlY: 2.1, basinY: 0.74 });
    expect(mon).toMatchObject({ x: 5, z: 6, spoutY: MONUMENT_FOUNTAIN.spoutY, basinR: MONUMENT_FOUNTAIN.basinR });
  });
});
