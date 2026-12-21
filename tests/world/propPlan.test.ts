import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { CHIMNEYS, PROP_ASSETS, propPath } from "@/world/assets";
import { planDecor } from "@/world/decor";
import { planIsland, isOnIsland } from "@/world/island";
import { planAnimals } from "@/world/life";
import { chimneyWorld } from "@/world/walk/buildingKit";
import { decorToProps, planExtras, planDistrictSigns, planWindmill } from "@/world/walk/propPlan";
import { mediumRepo } from "../fixtures/repos";

const layout = layoutRepo(mediumRepo());
const island = planIsland(layout.bounds, 300);

describe("prop kit", () => {
  it("has a GLB file for every prop asset, inside the triangle budgets", () => {
    for (const a of PROP_ASSETS) {
      expect(existsSync(join(process.cwd(), "public", propPath(a.name))), a.name).toBe(true);
      expect(a.tris).toBeLessThanOrEqual(a.name.startsWith("tree") ? 4000 : a.name.match(/sheep|dog|cat|chicken/) ? 8000 : 5000);
    }
  });
  it("turns every decor item into a known asset with a positive scale", () => {
    const props = decorToProps(planDecor(layout, 2000));
    expect(props.length).toBeGreaterThan(20);
    for (const p of props) {
      expect(PROP_ASSETS.some((a) => a.name === p.asset)).toBe(true);
      expect(p.scale).toBeGreaterThan(0);
    }
  });
  it("is deterministic", () => {
    expect(planExtras(layout, 2.4)).toEqual(planExtras(layout, 2.4));
    expect(planWindmill(layout, island)).toEqual(planWindmill(layout, island));
  });
});

describe("windmill", () => {
  it("stands on the island, clear of every lot", () => {
    const w = planWindmill(layout, island);
    expect(w).not.toBeNull();
    if (!w) return;
    expect(isOnIsland(island, w.x, w.z)).toBe(true);
    for (const l of layout.lots) expect(Math.hypot(l.x - w.x, l.z - w.z)).toBeGreaterThan(w.scale * 1.4);
  });
});

describe("life and smoke", () => {
  it("gives every animal a GLB species", () => {
    for (const a of planAnimals(layout, 40)) expect(["sheep", "dog", "cat", "chicken"]).toContain(a.species);
  });
  it("puts chimney smoke above the lot, inside the building's reach", () => {
    const lot = layout.lots.find((l) => l.style.archetype === "cottage") ?? layout.lots[0];
    const c = chimneyWorld(lot);
    expect(c).not.toBeNull();
    if (c) {
      expect(c.y).toBeGreaterThan(lot.height * 0.2);
      expect(Math.hypot(c.x - lot.x, c.z - lot.z)).toBeLessThan(Math.hypot(lot.width, lot.length));
    }
    expect(Object.keys(CHIMNEYS).length).toBeGreaterThan(20);
  });
});

describe("district signs", () => {
  const signs = planDistrictSigns(layout, 2.4);
  it("plants at most one per district, named after its folder, deterministically", () => {
    expect(signs.length).toBeGreaterThan(0);
    expect(signs.length).toBeLessThanOrEqual(layout.districts.filter((d) => d.level >= 1).length);
    expect(new Set(signs.map((s) => s.folderId)).size).toBe(signs.length);
    for (const s of signs) expect(layout.districts.find((d) => d.folderId === s.folderId)?.label).toBe(s.text);
    expect(planDistrictSigns(layout, 2.4)).toEqual(signs);
    for (const s of signs) expect(s.asset).toBe("district-sign");
  });
  it("never stands inside a lot", () => {
    for (const s of signs) {
      for (const l of layout.lots) {
        const c = Math.cos(l.rotationY);
        const n = Math.sin(l.rotationY);
        const lx = (s.x - l.x) * c - (s.z - l.z) * n;
        const lz = (s.x - l.x) * n + (s.z - l.z) * c;
        expect(Math.abs(lx) < l.width / 2 && Math.abs(lz) < l.length / 2).toBe(false);
      }
    }
  });
});

import { planVillagers, populationFor } from "@/world/life";
import { planStreetside } from "@/world/walk/propPlan";
import { layoutStage } from "@/world/walk/walkInterior";

describe("street furniture", () => {
  const items = planStreetside(layout, 2.4, 600);
  it("lines the streets with lamps, deterministically, within the cap", () => {
    expect(items.filter((i) => i.asset === "lamp").length).toBeGreaterThan(5);
    expect(planStreetside(layout, 2.4, 600)).toEqual(items);
    expect(planStreetside(layout, 2.4, 10)).toHaveLength(10);
    expect(planStreetside(layout, 2.4, 0)).toHaveLength(0);
    for (const i of items) expect(PROP_ASSETS.some((a) => a.name === i.asset)).toBe(true);
  });
  it("never stands inside a lot", () => {
    for (const s of items) {
      for (const l of layout.lots) {
        const c = Math.cos(l.rotationY);
        const n = Math.sin(l.rotationY);
        const lx = (s.x - l.x) * c - (s.z - l.z) * n;
        const lz = (s.x - l.x) * n + (s.z - l.z) * c;
        expect(Math.abs(lx) < l.width / 2 && Math.abs(lz) < l.length / 2).toBe(false);
      }
    }
  });
});

describe("townspeople", () => {
  it("grow with the size of the town, within the tier cap", () => {
    expect(populationFor(0, 40)).toBe(0);
    expect(populationFor(10, 40)).toBe(5);
    expect(populationFor(200, 40)).toBe(40);
    expect(populationFor(200, 14)).toBe(14);
    expect(populationFor(100, 40)).toBeGreaterThan(populationFor(30, 40));
  });
  it("walk the streets with seeded outfits", () => {
    const folk = planVillagers(layout, 12);
    expect(folk).toHaveLength(12);
    expect(planVillagers(layout, 12)).toEqual(folk);
    for (const v of folk) {
      expect(v.species.startsWith("villager-")).toBe(true);
      expect(v.outfit).toHaveLength(3);
      expect(PROP_ASSETS.some((a) => a.name === v.species)).toBe(true);
    }
  });
});

describe("interior doorway", () => {
  it("is plugged outside the door so the courier cannot walk out into open water", () => {
    const stage = layoutStage({ floors: [{ label: "Top level", depth: 4 }], rooms: [{ id: "r", name: "Whole file", kind: "function", x: 0, width: 4, depth: 4, floor: 0, props: { windows: 0, desks: 0, shelves: 0, lamps: 0 } }], bounds: { width: 6, depth: 8 } } as never, 2.4);
    const plug = stage.footprints.find((f) => f.z > 1);
    expect(plug).toBeTruthy();
    expect(Math.abs((plug?.x ?? 0) - stage.exit.x)).toBeLessThan(1);
  });
});

describe("district signs spacing", () => {
  it("keeps boards apart so nested districts never stack them", () => {
    const signs = planDistrictSigns(layout, 2.4);
    for (let i = 0; i < signs.length; i++) for (let j = i + 1; j < signs.length; j++) expect(Math.hypot(signs[i].x - signs[j].x, signs[i].z - signs[j].z)).toBeGreaterThanOrEqual(4 * 2.4);
  });
});
