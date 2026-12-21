import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { CHIMNEYS, PROP_ASSETS, propPath } from "@/world/assets";
import { planDecor } from "@/world/decor";
import { planIsland, isOnIsland } from "@/world/island";
import { planAnimals } from "@/world/life";
import { chimneyWorld } from "@/world/walk/buildingKit";
import { decorToProps, planExtras, planSignposts, planWindmill } from "@/world/walk/propPlan";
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

describe("signposts", () => {
  const signs = planSignposts(layout, 2.4);
  it("plants one per top-level district at most, deterministically", () => {
    expect(signs.length).toBeGreaterThan(0);
    expect(signs.length).toBeLessThanOrEqual(layout.districts.filter((d) => d.level === 1).length);
    expect(planSignposts(layout, 2.4)).toEqual(signs);
    for (const s of signs) expect(s.asset).toBe("signpost");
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
