import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { carriedBy, walkerLeg, type Animal } from "@/world/life";
import { planMarkets } from "@/world/marketPlan";
import { MENU_MAX, findFolder, shopMenu } from "@/world/shopMenu";
import { planShops, shopAt, shopFront } from "@/world/shops";
import { planRegulars, planTrips, townsfolk } from "@/world/walk/tripPlan";
import { isShow, planVendors } from "@/world/walk/vendorPlan";
import { allFiles, largeRepo, mediumRepo } from "../fixtures/repos";

// D-121: working shops. Customers come, buy and go; the courier is served from a menu of the shop's folder.
describe("shops", () => {
  for (const [name, make] of [["medium", mediumRepo], ["large", largeRepo]] as const) {
    const repo = make();
    const layout = layoutRepo(repo);
    const shops = planShops(layout, 3000);

    it(`${name}: every market stall and every street stand is a shop; shows are not`, () => {
      const stalls = planMarkets(layout).reduce((n, m) => n + m.stalls.length, 0);
      const stands = planVendors(layout, 3000).filter((v) => !isShow(v.kind));
      expect(shops.length).toBe(stalls + stands.length);
      expect(new Set(shops.map((s) => s.id)).size).toBe(shops.length);
      expect(planShops(layoutRepo(make()), 3000).map((s) => s.id)).toEqual(shops.map((s) => s.id));
    });

    it(`${name}: a shop serves from its front, not from behind`, () => {
      for (const s of shops.slice(0, 20)) {
        const f = shopFront(s);
        expect(shopAt(shops, f.x, f.z, 4)?.id).toBe(s.id);
        const bx = s.x - Math.sin(s.rotationY) * (s.d / 2 + 1);
        const bz = s.z - Math.cos(s.rotationY) * (s.d / 2 + 1);
        expect(shopAt([s], bx, bz, 4)).toBeNull();
      }
    });

    it(`${name}: a menu is the shop's folder, biggest files first, the same every time`, () => {
      for (const s of shops.slice(0, 12)) {
        const folder = findFolder(repo.root, s.folderId);
        expect(folder).not.toBeNull();
        const menu = shopMenu(s, folder);
        const files = allFiles(folder!).sort((a, b) => b.bytes - a.bytes || (a.path < b.path ? -1 : 1));
        expect(menu.items.length).toBe(Math.min(MENU_MAX, files.length));
        expect(menu.items.map((i) => i.fileId)).toEqual(files.slice(0, MENU_MAX).map((f) => f.id));
        expect(new Set(menu.items.map((i) => i.name)).size).toBe(menu.items.length);
        expect(shopMenu(s, folder)).toEqual(menu);
      }
    });

    it(`${name}: every street stand has a customer of its own, who buys what it sells`, () => {
      const vendors = planVendors(layout, 3000);
      const stands = vendors.filter((v) => !isShow(v.kind));
      const regulars = planRegulars(layout, vendors);
      const to = new Set(regulars.map((t) => t.id.slice(t.id.indexOf(">") + 1)));
      for (const v of stands) expect(to.has(v.id)).toBe(true);
      expect(new Set(regulars.map((t) => t.from.x + ":" + t.from.z)).size).toBe(regulars.length);
      const trips = planTrips(layout, null, vendors, 90).filter((t) => t.purpose === "shopping");
      for (const t of [...regulars, ...trips]) expect(t.goods).toBeDefined();
      for (const t of trips) expect(to.has(t.id.slice(t.id.indexOf(">") + 1))).toBe(true);
      for (const v of vendors.filter((x) => isShow(x.kind))) expect(to.has(v.id)).toBe(false);
    });

    it(`${name}: customers in town carry their shopping; market strollers buy at the counters`, () => {
      const folk = townsfolk(layout, null, 3000);
      const buyers = folk.filter((a) => a.ends?.some((e) => e?.buys));
      expect(buyers.length).toBeGreaterThan(0);
      expect(buyers.some((a) => a.purpose === "shopping")).toBe(true);
      // Most stalls' regulars find a way there along the streets.
      const stands = planVendors(layout, 3000).filter((v) => !isShow(v.kind)).length;
      expect(folk.filter((a) => a.id.startsWith("customer:")).length).toBeGreaterThan(stands * 0.6);
      expect(buyers.some((a) => a.seats !== undefined)).toBe(true);
    });
  }

  it("a customer walks out empty-handed, buys facing the counter, carries it home and goes indoors", () => {
    const goods = { carry: "bag" as const, color: "#ff0000" };
    const a: Animal = {
      id: "t",
      path: [{ x: 0, z: 0 }, { x: 10, z: 0 }],
      cumulative: [0, 10],
      length: 10,
      speed: 1,
      offset: 0,
      lane: 0,
      scale: 1.1,
      color: "#fff",
      species: "villager-a",
      dwell: 4,
      ends: [{ indoors: true, dwell: 20 }, { buys: goods, face: 1.2, dwell: 5 }],
    };
    expect(walkerLeg(a, 5)).toEqual({ at: null, from: 0 });
    expect(carriedBy(a, 5)).toBeNull();
    // At the counter from t 10 to 15: facing it, nothing in hand yet.
    expect(walkerLeg(a, 12).at).toBe(1);
    expect(carriedBy(a, 12)).toBeNull();
    // Walking home with it.
    expect(walkerLeg(a, 18)).toEqual({ at: null, from: 1 });
    expect(carriedBy(a, 18)).toEqual(goods);
    // Home at t 25, indoors for 20 seconds, then out again with empty hands.
    expect(walkerLeg(a, 30).at).toBe(0);
    expect(a.ends![0]!.indoors).toBe(true);
    expect(walkerLeg(a, 47)).toEqual({ at: null, from: 0 });
    expect(carriedBy(a, 47)).toBeNull();
  });
});
