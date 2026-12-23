import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { boxesMeet, freeRuns, marketFootprints, planMarket, STALL, tradeFor } from "@/world/marketPlan";
import { inSquareField, loopDistance, plazaShape, segDist, VERGE } from "@/world/plazaShape";
import { buildCollision } from "@/world/stream/collision";
import { planVehiclePlan } from "@/world/walk/vehiclePlan";
import { largeRepo, mediumRepo } from "../fixtures/repos";

describe("market square", () => {
  for (const [name, make] of [["medium", mediumRepo], ["large", largeRepo]] as const) {
    const layout = layoutRepo(make());
    const m = planMarket(layout)!;

    it(`${name}: one stall per top-level folder (as many as fit), named after it, deterministic`, () => {
      expect(m).not.toBeNull();
      expect(planMarket(layoutRepo(make()))).toEqual(m);
      const top = layout.districts.filter((d) => d.level === 1);
      expect(m.stalls.length).toBeGreaterThan(0);
      expect(m.stalls.length).toBeLessThanOrEqual(top.length);
      for (const s of m.stalls) {
        const d = top.find((t) => t.folderId === s.folderId);
        expect(d).toBeDefined();
        expect(s.label).toBe(d!.label);
      }
      expect(new Set(m.stalls.map((s) => s.folderId)).size).toBe(m.stalls.length);
    });

    const corners = (x: number, z: number, rot: number, hw: number, hd: number) => {
      const c = Math.cos(rot);
      const sn = Math.sin(rot);
      return [-1, 1].flatMap((lx) => [-1, 1].map((lz) => ({ x: x + lx * hw * c + lz * hd * sn, z: z - lx * hw * sn + lz * hd * c })));
    };
    const onPath = (x: number, z: number) => m.paths.some((p) => segDist(x, z, { x: p.x0, z: p.z0 }, { x: p.x1, z: p.z1 }) < p.half);

    it(`${name}: the paving fills the field, inside a verge, and is no circle`, () => {
      const { fieldHw, fieldHd } = m.shape;
      for (const p of m.outline) {
        expect(fieldHw - Math.abs(p.x - m.x)).toBeGreaterThanOrEqual(VERGE - 1e-6);
        expect(fieldHd - Math.abs(p.z - m.z)).toBeGreaterThanOrEqual(VERGE - 1e-6);
      }
      // Its area: most of the field (a circle in it would be under 79%).
      const area = Math.abs(m.outline.reduce((s, p, i) => s + p.x * m.outline[(i + 1) % m.outline.length].z - m.outline[(i + 1) % m.outline.length].x * p.z, 0)) / 2;
      expect(area / (4 * fieldHw * fieldHd)).toBeGreaterThan(0.8);
      // Every corner its own.
      expect(new Set(m.shape.radii.map((r) => r.toFixed(2))).size).toBe(4);
    });

    it(`${name}: stalls stand inside the kerb facing in, apart, and off every path`, () => {
      for (const s of m.stalls) {
        for (const c of corners(s.x, s.z, s.rotationY, STALL.w / 2, STALL.d / 2)) {
          expect(loopDistance(m.outline, c.x, c.z)).toBeLessThan(0);
          expect(onPath(c.x, c.z)).toBe(false);
        }
        // Front (+z of the stall) points into the square: a step in front is further from the kerb.
        const fx = s.x + Math.sin(s.rotationY) * 3;
        const fz = s.z + Math.cos(s.rotationY) * 3;
        expect(loopDistance(m.outline, fx, fz)).toBeLessThan(loopDistance(m.outline, s.x, s.z) - 2);
      }
      for (let i = 0; i < m.stalls.length; i++)
        for (let j = i + 1; j < m.stalls.length; j++) {
          const p = m.stalls[i];
          const q = m.stalls[j];
          expect(boxesMeet(p, p.rotationY, q, q.rotationY, STALL.w / 2, STALL.d / 2)).toBe(false);
        }
    });

    it(`${name}: the aisle loop is clear all the way round, on the paving`, () => {
      const fps = marketFootprints(m);
      for (let k = 0; k < m.aisle.length; k++) {
        const a = m.aisle[k];
        const b = m.aisle[(k + 1) % m.aisle.length];
        for (const t of [0, 0.5]) {
          const x = a.x + (b.x - a.x) * t;
          const z = a.z + (b.z - a.z) * t;
          expect(loopDistance(m.outline, x, z)).toBeLessThan(-1);
          for (const f of fps) {
            const dx = x - f.x;
            const dz = z - f.z;
            const c = Math.cos(f.rotationY);
            const s = Math.sin(f.rotationY);
            expect(Math.abs(dx * c - dz * s) < f.hw + 0.6 && Math.abs(dx * s + dz * c) < f.hd + 0.6).toBe(false);
          }
        }
      }
    });

    it(`${name}: a way in on every side, a pale path from each to the fountain; beds and the sculpture clear of the paths`, () => {
      expect(m.entrances.length).toBeGreaterThanOrEqual(4);
      for (const side of [0, 1, 2, 3]) {
        const n = [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ][side];
        expect(m.entrances.some((g) => g.nx * n[0] + g.nz * n[1] > 0.9)).toBe(true);
      }
      expect(m.paths.length).toBe(m.entrances.length);
      for (const p of m.paths) expect(Math.hypot(p.x1 - m.x, p.z1 - m.z)).toBeLessThan(m.rosette);
      for (const b of m.islands) {
        expect(Math.hypot(b.x - m.x, b.z - m.z) - b.r).toBeGreaterThan(m.rosette);
        expect(loopDistance(m.outline, b.x, b.z)).toBeLessThan(-b.r - STALL.d);
        for (const p of m.paths) expect(segDist(b.x, b.z, { x: p.x0, z: p.z0 }, { x: p.x1, z: p.z1 })).toBeGreaterThan(b.r + p.half);
      }
      for (let i = 0; i < m.islands.length; i++)
        for (let j = i + 1; j < m.islands.length; j++) expect(Math.hypot(m.islands[i].x - m.islands[j].x, m.islands[i].z - m.islands[j].z)).toBeGreaterThan(m.islands[i].r + m.islands[j].r);
      for (const sc of m.sculptures) expect(sc.label).toBe(layout.repoId.split("@")[0].split("/").pop()!.toLowerCase());
    });

    it(`${name}: benches face the fountain`, () => {
      for (const b of m.benches) {
        const d = Math.hypot(b.x - m.x, b.z - m.z);
        expect((Math.sin(b.rotationY) * (m.x - b.x) + Math.cos(b.rotationY) * (m.z - b.z)) / d).toBeGreaterThan(0.99);
      }
    });
  }

  it("the large town's square has room for a sculpture of the repository and beds round the fountain", () => {
    const m = planMarket(layoutRepo(largeRepo()))!;
    expect(m.sculptures.length).toBe(1);
    expect(m.islands.length).toBeGreaterThanOrEqual(2);
  });

  it("each town gets its own shape, and the same town the same one", () => {
    const a = plazaShape(layoutRepo(mediumRepo()))!;
    const b = plazaShape(layoutRepo(largeRepo()))!;
    expect(plazaShape(layoutRepo(mediumRepo()))).toEqual(a);
    expect(a.radii.map((r) => r / Math.min(a.hw, a.hd))).not.toEqual(b.radii.map((r) => r / Math.min(b.hw, b.hd)));
  });

  it("free stretches of a loop wrap round its start", () => {
    expect(freeRuns(100, [])).toEqual([[0, 100]]);
    expect(freeRuns(100, [[10, 20], [50, 60]])).toEqual([[20, 50], [60, 110]]);
    // A block across the start.
    expect(freeRuns(100, [[-5, 5], [40, 45]])).toEqual([[45, 95], [105, 140]]);
  });

  it("keeps vehicles out of the square's whole field", () => {
    const layout = layoutRepo(mediumRepo());
    const plan = planVehiclePlan(layout, buildCollision(layout));
    for (const r of plan.routes) for (const p of r.points) expect(inSquareField(layout, p.x, p.z, 0)).toBe(false);
    for (const p of plan.parked) expect(inSquareField(layout, p.x, p.z, 0)).toBe(false);
  });

  it("chooses goods from what a folder is", () => {
    expect(tradeFor("docs")).toBe("books");
    expect(tradeFor("tests")).toBe("remedies");
    expect(tradeFor("examples")).toBe("fruit");
    expect(tradeFor("src")).toBe("bakery");
    expect(tradeFor(".github")).toBe("pottery");
    expect(tradeFor("public")).toBe("flowers");
    expect(tradeFor("templates")).toBe("cloth");
  });
});
