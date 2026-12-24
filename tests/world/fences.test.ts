import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { PADDOCK, inPaddock, paddockToWorld, planAnimals } from "@/world/life";
import { pushOut } from "@/world/stream/collision";
import { meadowsFor, paddockFootprints } from "@/world/walk/propPlan";
import { PLAYER_SCALE } from "@/world/walk/state";
import { largeRepo, mediumRepo } from "../fixtures/repos";

// D-117: nothing walks through a paddock's rails. The courier bumps into them (in through the gate only); roaming animals keep clear.
describe("paddock fences", () => {
  for (const [name, repo] of [["medium", mediumRepo], ["large", largeRepo]] as const) {
    const layout = layoutRepo(repo());
    const meadows = meadowsFor(layout, 3000);

    it(`${name}: every rail is solid, the gate is open`, () => {
      expect(meadows.length).toBeGreaterThan(0);
      const rails = paddockFootprints(meadows, PLAYER_SCALE).filter((f) => f.kind === "fence");
      for (const m of meadows) {
        // Three sides closed all along; the gate side closed except its middle.
        for (const [lx, lz] of [[0, -PADDOCK.hz], [PADDOCK.hx, 0], [-PADDOCK.hx, 2], [-PADDOCK.hx + 1, PADDOCK.hz], [PADDOCK.hx - 1, PADDOCK.hz]]) {
          const p = paddockToWorld(m, lx, lz);
          expect(rails.some((f) => pushOut(f, p.x, p.z, 0.4) !== null)).toBe(true);
        }
        const gate = paddockToWorld(m, 0, PADDOCK.hz);
        expect(rails.some((f) => pushOut(f, gate.x, gate.z, 0.4) !== null)).toBe(false);
      }
    });

    it(`${name}: roaming animals never cross a paddock`, () => {
      const animals = planAnimals(layout, 60, { roam: true, fenced: meadows });
      for (const a of animals)
        for (let i = 1; i < a.path.length; i++) {
          const p = a.path[i - 1];
          const q = a.path[i];
          const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 0.5);
          for (let k = 0; k <= n; k++) expect(inPaddock(meadows, p.x + ((q.x - p.x) * k) / n, p.z + ((q.z - p.z) * k) / n)).toBe(false);
        }
    });
  }

  it("inPaddock is the paddock's own rectangle, turned with it", () => {
    const m = { x: 10, z: -4, rot: 0.7 };
    const inside = paddockToWorld(m, PADDOCK.hx - 0.2, PADDOCK.hz - 0.2);
    const outside = paddockToWorld(m, PADDOCK.hx + 0.3, 0);
    expect(inPaddock([m], inside.x, inside.z)).toBe(true);
    expect(inPaddock([m], outside.x, outside.z)).toBe(false);
    expect(inPaddock([m], outside.x, outside.z, 0.5)).toBe(true);
  });
});
