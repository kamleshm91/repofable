import { describe, expect, it } from "vitest";
import { boxMesh, curbs, disc, mergeMeshes, resample, ribbon, terrainMesh } from "@/lib/village/meshes";
import { planVillage } from "@/lib/village/planVillage";
import { groundHeight } from "@/lib/village/terrain";
import { tinyRepo } from "../../fixtures/repos";

const flat = () => 0;

describe("ribbon meshes", () => {
  it("resamples at most `step` apart and keeps the arc length", () => {
    const pts = resample([{ x: 0, z: 0 }, { x: 10, z: 0 }], 2);
    expect(pts.length).toBe(6);
    expect(pts[5].s).toBeCloseTo(10);
  });
  it("makes a strip of the right width that faces up", () => {
    const m = ribbon([{ x: 0, z: 0 }, { x: 10, z: 0 }], 6, { height: flat, lift: 0.1, tile: 4 });
    const xs = m.positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(6);
    for (let i = 0; i < m.indices.length; i += 3) {
      const p = (k: number) => [m.positions[m.indices[i + k] * 3], m.positions[m.indices[i + k] * 3 + 1], m.positions[m.indices[i + k] * 3 + 2]];
      const [a, b, c] = [p(0), p(1), p(2)];
      const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      expect(ny).toBeGreaterThan(0);
    }
    expect(m.positions.filter((_, i) => i % 3 === 1).every((y) => Math.abs(y - 0.1) < 1e-9)).toBe(true);
  });
  it("conforms to the terrain", () => {
    const m = ribbon([{ x: 0, z: 0 }, { x: 10, z: 0 }], 2, { height: (x) => x * 0.1, lift: 0, tile: 4 });
    const ys = m.positions.filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys)).toBeCloseTo(1, 1);
  });
  it("builds discs, curbs and merges without NaN", () => {
    const parts = [disc({ x: 0, z: 0 }, 3, { height: flat, lift: 0.1, tile: 4 }), curbs([{ x: 0, z: 0 }, { x: 8, z: 0 }], 6, { height: flat, lift: 0.1, tile: 2, raise: 0.1 })];
    const m = mergeMeshes(parts);
    expect(m.positions.every(Number.isFinite)).toBe(true);
    expect(Math.max(...m.indices)).toBeLessThan(m.positions.length / 3);
  });
});

describe("terrain mesh", () => {
  it("samples groundHeight, with the river bed below the water level", () => {
    const plan = planVillage(tinyRepo());
    const x = plan.river.center[Math.floor(plan.river.center.length / 2)];
    expect(groundHeight(plan, x.x, x.z)).toBeLessThan(plan.river.level);
    const t = terrainMesh(plan, { step: 10, minX: plan.bounds.minX, minZ: plan.bounds.minZ, maxX: plan.bounds.maxX, maxZ: plan.bounds.maxZ });
    expect(t.positions.length / 3).toBe(t.uvs.length / 2);
    expect(t.colors?.length).toBe(t.positions.length);
    expect(t.positions.every(Number.isFinite)).toBe(true);
  });
});

describe("boxMesh", () => {
  it("has outward faces and uv in meters", () => {
    const m = boxMesh({ x: 0, y: 0, z: 0 }, { x: 2, y: 1, z: 4 }, 0.7, 2);
    expect(m.positions.length / 3).toBe(24);
    for (let i = 0; i < m.indices.length; i += 3) {
      const P = (k: number) => [0, 1, 2].map((a) => m.positions[m.indices[i + k] * 3 + a]);
      const [a, b, c] = [P(0), P(1), P(2)];
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const centroid = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
      expect(n[0] * centroid[0] + n[1] * centroid[1] + n[2] * centroid[2]).toBeGreaterThan(0); // points away from the center
    }
    expect(Math.max(...m.uvs)).toBeCloseTo(2); // 4 m long / 2 m tile
  });
});
