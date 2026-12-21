import { describe, expect, it } from "vitest";
import { buildChunkIndex } from "@/world/stream/chunkIndex";
import { DEFAULT_RINGS, StreamPlanner, scaleRings } from "@/world/stream/rings";
import { QUALITIES, QUALITY_SETTINGS } from "@/world/quality";
import { fireflyBase } from "@/world/walk/Fireflies";
import { parseWalkLink, writeWalkLink } from "@/world/walk/shareLink";
import { layoutRepo } from "@/lib/layout";
import { mediumRepo } from "../fixtures/repos";

describe("share link", () => {
  it("round-trips position, facing and night, and keeps other parameters", () => {
    const base = new URLSearchParams("repo=a%2Fb&walk=1&quality=low");
    const written = writeWalkLink(base, { x: 12.34, z: -5.6, yaw: 1.234, night: true });
    expect(written.get("repo")).toBe("a/b");
    expect(written.get("quality")).toBe("low");
    expect(parseWalkLink(written)).toEqual({ x: 12.3, z: -5.6, yaw: 1.23, night: true });
    expect(writeWalkLink(written, { x: 0, z: 0, yaw: 0, night: false }).has("n")).toBe(false);
  });
  it("ignores malformed values", () => {
    expect(parseWalkLink(new URLSearchParams("p=1&r=abc"))).toEqual({});
    expect(parseWalkLink(new URLSearchParams("p=NaN,2"))).toEqual({});
  });
});

describe("quality tiers", () => {
  it("draw less of the town as the tier drops", () => {
    const rings = QUALITIES.map((q) => QUALITY_SETTINGS[q].rings);
    expect(rings).toEqual([...rings].sort((a, b) => b - a));
    expect(rings[0]).toBe(1);
  });
  it("planner follows a ring change: fewer chunks stay loaded on a lower tier", () => {
    const index = buildChunkIndex(layoutRepo(mediumRepo()));
    const planner = new StreamPlanner(index);
    planner.update(0, 0, 0, 0);
    const full = planner.loaded.size;
    planner.setConfig(scaleRings(DEFAULT_RINGS, 0.4));
    planner.update(0, 0, 0, 0);
    expect(planner.loaded.size).toBeLessThanOrEqual(full);
  });
});

describe("fireflies", () => {
  it("are deterministic and stay in the cell", () => {
    expect(fireflyBase(3)).toEqual(fireflyBase(3));
    for (let i = 0; i < 70; i++) {
      const b = fireflyBase(i);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x).toBeLessThan(110);
      expect(b.y).toBeGreaterThan(0.7);
    }
  });
});

import { DAY_SECONDS, lightDirAt, lookAt, nightAt, rayStrength, sunPathAt } from "@/world/daynight";
import { PUFFS_PER_CLOUD, SKY_CELL, cloudXAt, planSkyCloud, wrapAround } from "@/world/walk/skyPlan";

describe("day cycle", () => {
  it("is bright at midday, dark at midnight, and ramps through dusk and dawn", () => {
    expect(nightAt(12)).toBe(0);
    expect(nightAt(0)).toBe(1);
    expect(nightAt(23)).toBe(1);
    expect(nightAt(18)).toBeGreaterThan(0.1);
    expect(nightAt(18)).toBeLessThan(0.9);
    expect(nightAt(6)).toBeGreaterThan(0.1);
    expect(nightAt(6)).toBeLessThan(0.9);
    expect(nightAt(24 + 12)).toBe(nightAt(12));
    // Monotonic from 17:00 to 19:30.
    let last = -1;
    for (let h = 17; h <= 19.5; h += 0.25) {
      expect(nightAt(h)).toBeGreaterThanOrEqual(last);
      last = nightAt(h);
    }
  });
  it("keeps the day and night looks and warms the sky in between", () => {
    expect(lookAt(0).skyHorizon).toBe("#" + lookAt(0).skyHorizon.slice(1));
    expect(lookAt(0).cloud).toBe("#ffffff");
    expect(lookAt(0.5).skyHorizon).not.toBe(lookAt(0).skyHorizon);
    expect(lookAt(0.5).sun).not.toBe(lookAt(1).sun);
    expect(lookAt(1).cloud).not.toBe(lookAt(0).cloud);
  });
  it("moves the sun east to west, and keeps the light above the ground", () => {
    expect(sunPathAt(6)[0]).toBeCloseTo(1);
    expect(sunPathAt(12)[1]).toBeCloseTo(1);
    expect(sunPathAt(18)[0]).toBeCloseTo(-1);
    expect(sunPathAt(22)[1]).toBeLessThan(0);
    for (let h = 0; h < 24; h += 0.5) {
      const d = lightDirAt(h, nightAt(h));
      expect(d[1]).toBeGreaterThan(0.15);
      expect(Math.hypot(...d)).toBeCloseTo(1);
    }
  });
  it("shines rays only while the sun is up", () => {
    expect(rayStrength(12, 0)).toBeCloseTo(1);
    expect(rayStrength(22, 1)).toBe(0);
    expect(rayStrength(12, 1)).toBe(0);
    expect(rayStrength(18.5, nightAt(18.5))).toBeLessThan(rayStrength(15, 0));
    expect(DAY_SECONDS).toBeGreaterThan(60);
  });
});

describe("sky clouds", () => {
  it("are the same every time and sit above the town", () => {
    expect(planSkyCloud(3)).toEqual(planSkyCloud(3));
    for (let i = 0; i < 20; i++) {
      const c = planSkyCloud(i);
      expect(c.y).toBeGreaterThanOrEqual(110);
      expect(c.puffs).toHaveLength(PUFFS_PER_CLOUD);
    }
  });
  it("wrap round the viewer and drift with the wind", () => {
    for (const v of [-5000, -10, 0, 700, 123456]) {
      const w = wrapAround(v, 50);
      expect(Math.abs(w - 50)).toBeLessThanOrEqual(SKY_CELL / 2);
      expect((w - v) % SKY_CELL).toBeCloseTo(0, 5);
    }
    const c = planSkyCloud(1);
    expect(cloudXAt(c, 100)).toBeGreaterThan(cloudXAt(c, 0));
  });
});

import { gradeAt } from "@/world/daynight";

describe("colour grade", () => {
  it("is cool and rich by day, golden at dusk, muted at night, and always valid", () => {
    const day = gradeAt(0, 0);
    const dusk = gradeAt(0.5, 1);
    const night = gradeAt(1, 0);
    expect(day.saturation).toBeGreaterThan(1);
    expect(night.saturation).toBeLessThan(1);
    expect(dusk.highlightAmount).toBeGreaterThan(day.highlightAmount);
    expect(lookAt(0.5).grade).toEqual(gradeAt(0.5, 1));
    for (const g of [day, dusk, night]) {
      expect(g.shadow).toMatch(/^#[0-9a-f]{6}$/);
      expect(g.highlight).toMatch(/^#[0-9a-f]{6}$/);
      for (const a of [g.shadowAmount, g.highlightAmount]) {
        expect(a).toBeGreaterThanOrEqual(0);
        expect(a).toBeLessThanOrEqual(1);
      }
    }
  });
});

import { starDirections } from "@/world/walk/Stars";

describe("stars", () => {
  it("are the same every night, on the upper sky, unit length", () => {
    const a = starDirections(50);
    expect(Array.from(starDirections(50))).toEqual(Array.from(a));
    for (let i = 0; i < 50; i++) {
      expect(a[i * 3 + 1]).toBeGreaterThan(0.04);
      expect(Math.hypot(a[i * 3], a[i * 3 + 1], a[i * 3 + 2])).toBeCloseTo(1);
    }
  });
});
