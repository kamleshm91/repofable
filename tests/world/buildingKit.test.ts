import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assetPath, BUILDING_ASSETS } from "@/world/assets";
import { fitScale, MAX_SCALE, MIN_SCALE, pickAsset } from "@/world/walk/buildingKit";
import type { Archetype, LotLayout } from "@/types";

const ARCHETYPES: Archetype[] = ["cottage", "townhouse", "tower", "barn", "hall", "workshop", "library", "shop", "cabin"];

function lot(archetype: Archetype, fileId: string, width = 10, length = 10): LotLayout {
  return { fileId, folderId: "f", x: 0, z: 0, width, length, height: 6, rotationY: 0, style: { archetype, roofStyle: "gable", wallColor: "#fff", roofColor: "#f00", accentColor: "#00f", floors: 2, seed: 7 } };
}

describe("building kit manifest", () => {
  it("has near and far GLB files for every asset", () => {
    for (const a of BUILDING_ASSETS) {
      for (const level of ["near", "far"] as const) expect(existsSync(join(process.cwd(), "public", assetPath(a.name, level))), `${a.name} ${level}`).toBe(true);
    }
  });
  it("has at least six variants of every archetype", () => {
    for (const k of ARCHETYPES) expect(BUILDING_ASSETS.filter((a) => a.archetype === k).length, k).toBeGreaterThanOrEqual(6);
  });
  it("covers every archetype and the town hall", () => {
    for (const k of ARCHETYPES) expect(BUILDING_ASSETS.some((a) => a.archetype === k), k).toBe(true);
    expect(BUILDING_ASSETS.some((a) => a.archetype === "town_hall")).toBe(true);
  });
  it("keeps near models inside the 15k triangle budget (60k for the hall) and far under 300", () => {
    for (const a of BUILDING_ASSETS) {
      expect(a.tris).toBeLessThanOrEqual(a.archetype === "town_hall" ? 60_000 : 15_000);
      expect(a.farTris).toBeLessThanOrEqual(300);
    }
  });
});

describe("asset choice", () => {
  it("is deterministic and matches the archetype", () => {
    for (const k of ARCHETYPES) {
      const a = pickAsset(lot(k, "src/a.ts"));
      expect(pickAsset(lot(k, "src/a.ts")).name).toBe(a.name);
      expect(a.archetype).toBe(k);
    }
  });
  it("uses several variants across files and the hall for the entry lot", () => {
    const names = new Set(Array.from({ length: 40 }, (_, i) => pickAsset(lot("shop", `f${i}.ts`)).name));
    expect(names.size).toBeGreaterThan(1);
    expect(pickAsset(lot("shop", "x"), true).archetype).toBe("town_hall");
  });
  it("keeps the scale within the walkable range", () => {
    const a = pickAsset(lot("cottage", "a"));
    expect(fitScale(a, lot("cottage", "a", 2, 2))).toBe(MIN_SCALE);
    expect(fitScale(a, lot("cottage", "a", 80, 80))).toBe(MAX_SCALE);
  });
});
