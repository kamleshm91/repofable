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
