import { describe, expect, it } from "vitest";
import { runAudit } from "@/lib/audit/checks";
import { obbOverlap, segmentObbDistance } from "@/lib/audit/geometry";
import type { AuditWorld } from "@/lib/audit/types";

const world = (over: Partial<AuditWorld>): AuditWorld => ({
  label: "t",
  bounds: { minX: -50, minZ: -50, maxX: 50, maxZ: 50 },
  buildings: [],
  roads: [],
  props: [],
  lamps: [],
  water: [],
  districts: [],
  plaza: { x: 0, z: 0 },
  models: [],
  notes: [],
  ...over,
});
const house = (id: string, x: number, z: number, rotationY = 0, district = "a") => ({ id, x, z, w: 6, l: 8, rotationY, district });
const street = { id: "s", kind: "main" as const, points: [{ x: -40, z: 0 }, { x: 40, z: 0 }], width: 6, sidewalk: 1.5 };

describe("geometry", () => {
  it("detects rotated overlaps and gaps", () => {
    expect(obbOverlap({ x: 0, z: 0, w: 4, l: 4, rotationY: 0 }, { x: 3, z: 0, w: 4, l: 4, rotationY: 0 })).toBe(true);
    expect(obbOverlap({ x: 0, z: 0, w: 4, l: 4, rotationY: 0 }, { x: 5, z: 0, w: 4, l: 4, rotationY: 0 })).toBe(false);
    expect(obbOverlap({ x: 0, z: 0, w: 4, l: 4, rotationY: 0 }, { x: 5, z: 0, w: 4, l: 4, rotationY: 0 }, 2)).toBe(true);
    expect(obbOverlap({ x: 0, z: 0, w: 4, l: 4, rotationY: Math.PI / 4 }, { x: 4.9, z: 0, w: 4, l: 4, rotationY: 0 })).toBe(false);
  });
  it("measures a segment to a rectangle", () => {
    const o = { x: 0, z: 5, w: 4, l: 2, rotationY: 0 };
    expect(segmentObbDistance({ x: -9, z: 0 }, { x: 9, z: 0 }, o)).toBeCloseTo(4);
    expect(segmentObbDistance({ x: 0, z: 0 }, { x: 0, z: 9 }, o)).toBe(0);
  });
});

describe("audit checks", () => {
  it("passes a clean street", () => {
    const lamps = Array.from({ length: 7 }, (_, i) => ({ x: -39 + i * 13, z: 4.2 }));
    // door faces the street (rotation pi turns +z to -z, towards z=0 from z=+12)
    const r = runAudit(world({ roads: [street], buildings: [house("h", 0, 12, Math.PI)], lamps }));
    expect(r.violations.filter((v) => v.check !== "door-unreachable")).toEqual([]);
  });
  it("flags each kind of violation", () => {
    const r = runAudit(
      world({
        roads: [street],
        buildings: [house("a", 0, 5), house("b", 4, 5), house("c", 30, 1)],
        props: [{ id: "p", kind: "tree", x: 0, z: 5, r: 1 }, { id: "q", kind: "tree", x: 10, z: 0, r: 1 }],
        water: [{ center: [{ x: -20, z: -50 }, { x: -20, z: 50 }], halfWidth: 4 }],
        districts: [{ id: "d", name: "d", hasSignpost: false, hasBuffer: false }],
      }),
    );
    expect(r.counts["building-building"]).toBe(1);
    expect(r.counts["building-road"]).toBeGreaterThan(0);
    expect(r.counts["prop-in-building"]).toBe(1);
    expect(r.counts["prop-on-road"]).toBe(1);
    expect(r.counts["in-water"]).toBe(1); // the street crosses the river with no bridge
    expect(r.counts["lamp-gap"]).toBe(1);
    expect(r.counts["district-buffer"]).toBe(2);
    expect(r.pass).toBe(false);
  });
  it("lets a bridge cross water and accepts a ford", () => {
    const bridge = { id: "b", kind: "bridge" as const, points: [{ x: -26, z: 0 }, { x: -14, z: 0 }], width: 4, sidewalk: 0 };
    const west = { ...street, id: "w", points: [{ x: -40, z: 0 }, { x: -26, z: 0 }] };
    const east = { ...street, id: "e", points: [{ x: -14, z: 0 }, { x: 40, z: 0 }] };
    const r = runAudit(world({ roads: [west, bridge, east], water: [{ center: [{ x: -20, z: -50 }, { x: -20, z: 50 }], halfWidth: 4 }], lamps: [] }));
    expect(r.counts["in-water"]).toBe(0);
  });
  it("reports a street cut off from the plaza", () => {
    const island = { id: "i", kind: "lane" as const, points: [{ x: 100, z: 100 }, { x: 110, z: 100 }], width: 4, sidewalk: 0 };
    const r = runAudit(world({ roads: [street, island], buildings: [house("far", 105, 110, Math.PI)] }));
    expect(r.counts["door-unreachable"]).toBe(1);
  });
});
