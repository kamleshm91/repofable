import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { planMarket } from "@/world/marketPlan";
import { allProps } from "@/world/walk/propPlan";
import { planVendors, VENDOR_SIZE, vendorCap, vendorFootprints } from "@/world/walk/vendorPlan";
import { largeRepo, mediumRepo } from "../fixtures/repos";

const segDist = (x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) => {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - (a.x + ex * t), z - (a.z + ez * t));
};

describe("street vendors", () => {
  for (const [name, make] of [["medium", mediumRepo], ["large", largeRepo]] as const) {
    const layout = layoutRepo(make());
    const vendors = planVendors(layout, 3000);

    it(`${name}: spread over many neighbourhoods, deterministic and capped by tier`, () => {
      expect(vendors.length).toBeGreaterThan(3);
      expect(vendors.length).toBeLessThanOrEqual(vendorCap(3000));
      expect(planVendors(layout, 800).length).toBeLessThanOrEqual(vendorCap(800));
      expect(planVendors(layout, 0)).toHaveLength(0);
      expect(planVendors(layoutRepo(make()), 3000)).toEqual(vendors);
      expect(new Set(vendors.map((v) => v.folderId)).size).toBeGreaterThan(Math.min(3, vendors.length - 1));
      expect(new Set(vendors.map((v) => v.kind)).size).toBeGreaterThan(1);
    });

    it(`${name}: each stands beside its own folder's street, facing it, off every street and footpath`, () => {
      for (const v of vendors) {
        const own = layout.roads.filter((r) => r.id.startsWith(v.folderId + "#street-"));
        const d = Math.min(...own.map((r) => segDist(v.x, v.z, r.points[0], r.points[r.points.length - 1]) - r.width / 2));
        expect(d).toBeGreaterThan(0.4);
        expect(d).toBeLessThan(0.6 + VENDOR_SIZE[v.kind].d);
        // Facing the street: a step forward gets closer to it.
        const fx = v.x + Math.sin(v.rotationY);
        const fz = v.z + Math.cos(v.rotationY);
        const ahead = Math.min(...own.map((r) => segDist(fx, fz, r.points[0], r.points[r.points.length - 1]) - r.width / 2));
        expect(ahead).toBeLessThan(d);
        for (const r of layout.roads) if (r.kind === "street") for (let i = 1; i < r.points.length; i++) expect(segDist(v.x, v.z, r.points[i - 1], r.points[i])).toBeGreaterThan(r.width / 2);
      }
    });

    it(`${name}: clear of houses, the market, scenery and each other`, () => {
      const m = planMarket(layout);
      const props = allProps(layout, 3000);
      for (const v of vendors) {
        const reach = Math.hypot(VENDOR_SIZE[v.kind].w, VENDOR_SIZE[v.kind].d) / 2;
        for (const l of layout.lots) {
          const dx = v.x - l.x;
          const dz = v.z - l.z;
          const c = Math.cos(l.rotationY);
          const s = Math.sin(l.rotationY);
          expect(Math.abs(dx * c - dz * s) < l.width / 2 && Math.abs(dx * s + dz * c) < l.length / 2).toBe(false);
        }
        if (m) expect(Math.hypot(v.x - m.x, v.z - m.z)).toBeGreaterThan(m.radius + reach);
        for (const p of props) expect(Math.hypot(p.x - v.x, p.z - v.z)).toBeGreaterThan(reach * 0.5);
        for (const o of vendors) if (o !== v) expect(Math.hypot(o.x - v.x, o.z - v.z)).toBeGreaterThanOrEqual(16);
      }
      expect(vendorFootprints(vendors).length).toBe(vendors.length + vendors.filter((v) => v.shopper).length);
    });
  }
});
