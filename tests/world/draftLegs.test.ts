import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { buildRig, poseRig } from "@/world/walk/vehicles/models";

describe("draft animals", () => {
  for (const kind of ["donkey-cart", "horse-wagon"] as const) {
    it(`${kind}: legs step from the hip, hooves stay under the animal and on the ground`, () => {
      const rig = buildRig(kind, 0, false);
      const legs = [...rig.legsA, ...rig.legsB].flatMap((g) => g.children);
      expect(legs.length).toBeGreaterThanOrEqual(4);
      const hips = legs.map((l) => l.getWorldPosition(new Vector3()));
      let swung = 0;
      for (let k = 0; k < 24; k++) {
        poseRig(rig, k * 0.37, 4, k * 0.1, 0, 0);
        rig.root.updateMatrixWorld(true);
        legs.forEach((leg, i) => {
          // The hip does not move; the hoof (bottom of the leg) swings a little forward or back of it and never leaves the ground by much.
          const hip = leg.getWorldPosition(new Vector3());
          expect(hip.distanceTo(hips[i])).toBeLessThan(0.05);
          const bottom = new Vector3();
          leg.traverse((o) => {
            if ("geometry" in o) {
              const g = (o as unknown as { geometry: { boundingBox: { min: Vector3 } | null; computeBoundingBox(): void } }).geometry;
              g.computeBoundingBox();
              bottom.copy(new Vector3(0, g.boundingBox!.min.y, 0)).applyMatrix4(o.matrixWorld);
            }
          });
          const lean = Math.abs(bottom.z - hip.z);
          if (lean > 0.05) swung++;
          expect(lean).toBeLessThan(hip.y * 0.6);
          expect(bottom.y).toBeLessThan(0.25);
        });
      }
      expect(swung).toBeGreaterThan(10);
    });
  }
});
