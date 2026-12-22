import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { planMarket } from "@/world/marketPlan";
import { allProps } from "@/world/walk/propPlan";
import { crowdSpots, isShow, planVendors, ringCap, VENDOR_GAP, VENDOR_SIZE, vendorCap, vendorFootprints } from "@/world/walk/vendorPlan";
import { isOnIsland, planIsland } from "@/world/island";
import { RING_WIDTH, townStreets } from "@/world/streetNetwork";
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
    const everyone = planVendors(layout, 3000);
    // Colony vendors stand on the colonies' streets; the ring road's stalls and shows are checked on their own below.
    const vendors = everyone.filter((v) => !v.id.startsWith("ring-road#"));
    const ringside = everyone.filter((v) => v.id.startsWith("ring-road#"));

    it(`${name}: spread over many neighbourhoods, deterministic and capped by tier`, () => {
      expect(vendors.length).toBeGreaterThan(3);
      expect(vendors.length).toBeLessThanOrEqual(vendorCap(3000, layout.lots.length));
      expect(planVendors(layout, 800).filter((v) => !v.id.startsWith("ring-road#")).length).toBeLessThanOrEqual(vendorCap(800, layout.lots.length));
      expect(ringside.length).toBeLessThanOrEqual(ringCap(3000));
      expect(planVendors(layout, 0)).toHaveLength(0);
      expect(planVendors(layoutRepo(make()), 3000)).toEqual(everyone);
      expect(new Set(vendors.map((v) => v.folderId)).size).toBeGreaterThan(Math.min(3, vendors.length - 1));
      expect(new Set(vendors.map((v) => v.kind)).size).toBeGreaterThan(1);
      // Plans the 3000-file town again from scratch: slow when the whole suite runs in parallel.
    }, 20_000);

    it(`${name}: each stands beside its own folder's street, facing it, off every street and footpath`, () => {
      for (const v of vendors) {
        // Its own street, or a street along the folder's edge: the street it faces is the nearest one.
        const own = layout.roads.filter((r) => r.kind === "street");
        const d = Math.min(...own.map((r) => segDist(v.x, v.z, r.points[0], r.points[r.points.length - 1]) - r.width / 2));
        expect(d).toBeGreaterThan(0.4);
        expect(d).toBeLessThan(0.6 + VENDOR_SIZE[v.kind].d);
        // Facing the street: a step forward gets closer to it.
        const fx = v.x + Math.sin(v.rotationY);
        const fz = v.z + Math.cos(v.rotationY);
        const ahead = Math.min(...own.map((r) => segDist(fx, fz, r.points[0], r.points[r.points.length - 1]) - r.width / 2));
        expect(ahead).toBeLessThan(d);
        // Off every street as walked: carried-on ends and the ring road included.
        for (const r of townStreets(layout)) if (r.kind === "street") for (let i = 1; i < r.points.length; i++) expect(segDist(v.x, v.z, r.points[i - 1], r.points[i])).toBeGreaterThan(r.width / 2);
      }
    });

    it(`${name}: clear of houses, the market, scenery and each other`, () => {
      const m = planMarket(layout);
      const props = allProps(layout, 3000);
      // Counted rather than asserted one by one: the large town has thousands of lots and props.
      let bad = 0;
      for (const v of vendors) {
        const reach = Math.hypot(VENDOR_SIZE[v.kind].w, VENDOR_SIZE[v.kind].d) / 2;
        for (const l of layout.lots) {
          const dx = v.x - l.x;
          const dz = v.z - l.z;
          const c = Math.cos(l.rotationY);
          const s = Math.sin(l.rotationY);
          if (Math.abs(dx * c - dz * s) < l.width / 2 && Math.abs(dx * s + dz * c) < l.length / 2) bad++;
        }
        if (m && Math.hypot(v.x - m.x, v.z - m.z) <= m.radius + reach) bad++;
        for (const p of props) if (Math.hypot(p.x - v.x, p.z - v.z) <= reach * 0.5) bad++;
        for (const o of vendors) if (o !== v && Math.hypot(o.x - v.x, o.z - v.z) < VENDOR_GAP) bad++;
      }
      expect(bad).toBe(0);
      expect(vendorFootprints(everyone).length).toBe(everyone.length + everyone.filter((v) => v.shopper).length + everyone.reduce((n, v) => n + v.crowd.length, 0));
    });

    it(`${name}: stalls and shows all round the ring road, outside it, facing it, on land, each with its colony's name`, () => {
      const ring = townStreets(layout).find((r) => r.id === "ring-road")!;
      const island = planIsland(layout.bounds, 0);
      const toRing = (x: number, z: number) => Math.min(...ring.points.slice(1).map((p, i) => segDist(x, z, ring.points[i], p)));
      expect(ringside.length).toBeGreaterThan(20);
      expect(ringside.filter((v) => isShow(v.kind)).length).toBeGreaterThan(5);
      expect(new Set(ringside.map((v) => v.kind)).size).toBe(6);
      // All round: every side of the town has some.
      const sides = new Set(ringside.map((v) => (Math.abs(v.x) / layout.bounds.width > Math.abs(v.z) / layout.bounds.depth ? (v.x > 0 ? "e" : "w") : v.z > 0 ? "s" : "n")));
      expect(sides.size).toBe(4);
      for (const v of everyone) for (const p of crowdSpots(v)) expect(toRing(p.x, p.z) > RING_WIDTH / 2 + 0.5 || !v.id.startsWith("ring-road#")).toBe(true);
      for (const v of ringside) {
        const d = toRing(v.x, v.z);
        expect(d).toBeGreaterThan(RING_WIDTH / 2 + VENDOR_SIZE[v.kind].d / 2);
        expect(d).toBeLessThan(RING_WIDTH / 2 + 6);
        // Outside the town's rectangle, facing the road.
        expect(Math.abs(v.x) > layout.bounds.width / 2 || Math.abs(v.z) > layout.bounds.depth / 2).toBe(true);
        expect(toRing(v.x + Math.sin(v.rotationY), v.z + Math.cos(v.rotationY))).toBeLessThan(d);
        expect(isOnIsland(island, v.x, v.z)).toBe(true);
        expect(layout.districts.find((d) => d.folderId === v.folderId)?.label).toBe(v.label);
        expect(v.crowd.length > 0).toBe(isShow(v.kind));
      }
    });
  }

  it("grow with the repo: a bigger town has more, and most colonies get one", () => {
    const med = layoutRepo(mediumRepo());
    const big = layoutRepo(largeRepo());
    expect(vendorCap(3000, big.lots.length)).toBeGreaterThan(vendorCap(3000, med.lots.length));
    expect(planVendors(big, 3000).length).toBeGreaterThan(planVendors(med, 3000).length);
    // The ring grows with the town, and so does its line of stalls (until the tier's cap).
    expect(planVendors(big, 800).filter((v) => v.id.startsWith("ring-road#")).length).toBeGreaterThanOrEqual(planVendors(med, 800).filter((v) => v.id.startsWith("ring-road#")).length);
    for (const layout of [med, big]) {
      const vendors = planVendors(layout, 3000).filter((v) => !v.id.startsWith("ring-road#"));
      const withFiles = layout.districts.filter((d) => d.level >= 1 && layout.lots.some((l) => l.fileId.startsWith(d.folderId)));
      const served = new Set(vendors.map((v) => v.folderId));
      // Capped towns may leave the smallest colonies out; an uncapped one serves most of them.
      if (vendors.length < vendorCap(3000, layout.lots.length)) expect(served.size / withFiles.length).toBeGreaterThan(0.6);
    }
  }, 20_000);
});
