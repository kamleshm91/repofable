import { describe, expect, it } from "vitest";
import type { SymbolNode } from "@/types";
import { layoutInterior, roomCountOf } from "@/world/interiorLayout";
import { indexFootprints, resolveMove } from "@/world/stream/collision";
import { arrivalAt, nearestRoadPoint } from "@/world/walk/teleport";
import { STAGE_X, layoutStage } from "@/world/walk/walkInterior";

const sym = (name: string, kind: SymbolNode["symbolKind"], start: number, end: number): SymbolNode =>
  ({ id: `f#${name}`, name, symbolKind: kind, startLine: start, endLine: end, params: ["a", "b"], exported: true } as unknown as SymbolNode);

const symbols = [sym("a", "function", 1, 10), sym("b", "function", 12, 40), sym("C", "class", 50, 120), sym("m1", "method", 52, 60), sym("m2", "method", 62, 90)];
const layout = layoutInterior("f", symbols, 130);
const K = 2.4;

describe("walkable interior", () => {
  const stage = layoutStage(layout, K);
  it("has one book per room, so the book count equals the symbol count", () => {
    expect(stage.books.length).toBe(layout.rooms.length);
    expect(roomCountOf(layout)).toBeGreaterThan(0);
    expect(new Set(stage.books.map((b) => b.roomId)).size).toBe(stage.books.length);
  });
  it("is deterministic", () => {
    expect(layoutStage(layout, K)).toEqual(stage);
  });
  it("lets the courier arrive and walk to the first book without being stuck in a wall", () => {
    const world = indexFootprints(stage.footprints);
    const r = 0.3 * K;
    let { x, z } = stage.spawn;
    expect(world.near(x, z, r).some((f) => Math.hypot(f.hw, f.hd) > 0 && Math.abs(f.x - x) < f.hw + r && Math.abs(f.z - z) < f.hd + r)).toBe(false);
    const book = stage.books[0];
    for (let i = 0; i < 400; i++) {
      const dx = Math.sign(book.x - x) * Math.min(0.2, Math.abs(book.x - x));
      const dz = Math.sign(book.z + 3 * K - z) * Math.min(0.2, Math.abs(book.z + 3 * K - z));
      ({ x, z } = resolveMove(world, null, x, z, dx, dz, r));
    }
    expect(Math.hypot(book.x - x, book.z - z)).toBeLessThan(3.6 * K);
  });
  it("keeps everything inside the stage footprint and far from the town", () => {
    expect(stage.spawn.x).toBe(STAGE_X);
    for (const b of stage.books) expect(Math.abs(b.x - STAGE_X)).toBeLessThan(stage.bounds.width / 2);
  });
});

describe("teleport", () => {
  it("finds the nearest street point and arrives outside the lot, facing its door", () => {
    const p = nearestRoadPoint({ roads: [{ id: "r", kind: "street", width: 4, points: [{ x: 0, z: 0 }, { x: 10, z: 0 }] }] }, 4, 9);
    expect(p).toEqual({ x: 4, z: 0 });
    const a = arrivalAt({ fileId: "x", folderId: "y", x: 0, z: 0, width: 10, length: 8, height: 5, rotationY: 0, style: { archetype: "cottage", roofStyle: "gable", wallColor: "#fff", roofColor: "#fff", accentColor: "#fff", floors: 1, seed: 1 } });
    expect(a.z).toBeGreaterThan(4);
    expect(a.yaw).toBe(0);
  });
});
