import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { marketFootprints, planMarket, STALL, tradeFor } from "@/world/marketPlan";
import { buildCollision } from "@/world/stream/collision";
import { planVehiclePlan } from "@/world/walk/vehiclePlan";
import { largeRepo, mediumRepo } from "../fixtures/repos";

const angleGap = (a: number, b: number) => {
  const d = Math.abs((((a - b) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
  return Math.min(d, 2 * Math.PI - d);
};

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

    it(`${name}: stalls stand inside the rim facing the middle, apart, and leave every street entrance open`, () => {
      for (const s of m.stalls) {
        const d = Math.hypot(s.x - m.x, s.z - m.z);
        const c = Math.cos(s.rotationY);
        const sn = Math.sin(s.rotationY);
        for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const wx = s.x + (lx * STALL.w * c) / 2 + (lz * STALL.d * sn) / 2;
          const wz = s.z - (lx * STALL.w * sn) / 2 + (lz * STALL.d * c) / 2;
          expect(Math.hypot(wx - m.x, wz - m.z)).toBeLessThanOrEqual(m.radius);
        }
        // Front (+z of the stall) points at the centre.
        const fx = Math.sin(s.rotationY);
        const fz = Math.cos(s.rotationY);
        expect((fx * (m.x - s.x) + fz * (m.z - s.z)) / d).toBeGreaterThan(0.99);
        const a = Math.atan2(s.z - m.z, s.x - m.x);
        for (const e of m.entrances) expect(angleGap(a, e.angle) - (STALL.w / 2) / d).toBeGreaterThan(e.half);
      }
      for (let i = 0; i < m.stalls.length; i++)
        for (let j = i + 1; j < m.stalls.length; j++) expect(Math.hypot(m.stalls[i].x - m.stalls[j].x, m.stalls[i].z - m.stalls[j].z)).toBeGreaterThan(STALL.w);
    });

    it(`${name}: the aisle between counters and seating is clear all the way round`, () => {
      const fps = marketFootprints(m);
      for (let k = 0; k < 96; k++) {
        const a = (k / 96) * Math.PI * 2;
        const x = m.x + Math.cos(a) * m.aisleR;
        const z = m.z + Math.sin(a) * m.aisleR;
        for (const f of fps) {
          const dx = x - f.x;
          const dz = z - f.z;
          const c = Math.cos(f.rotationY);
          const s = Math.sin(f.rotationY);
          const lx = dx * c - dz * s;
          const lz = dx * s + dz * c;
          expect(Math.abs(lx) < f.hw + 0.8 && Math.abs(lz) < f.hd + 0.8).toBe(false);
        }
        expect(Math.hypot(x - m.x, z - m.z)).toBeGreaterThan(m.fountainR + 1);
      }
    });

    it(`${name}: benches face the fountain`, () => {
      for (const b of m.benches) {
        const d = Math.hypot(b.x - m.x, b.z - m.z);
        expect((Math.sin(b.rotationY) * (m.x - b.x) + Math.cos(b.rotationY) * (m.z - b.z)) / d).toBeGreaterThan(0.99);
      }
    });
  }

  it("keeps vehicles out of the square", () => {
    const layout = layoutRepo(mediumRepo());
    const m = planMarket(layout)!;
    const plan = planVehiclePlan(layout, buildCollision(layout));
    for (const r of plan.routes) for (const p of r.points) expect(Math.hypot(p.x - m.x, p.z - m.z)).toBeGreaterThan(m.radius);
    for (const p of plan.parked) expect(Math.hypot(p.x - m.x, p.z - m.z)).toBeGreaterThan(m.radius);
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
