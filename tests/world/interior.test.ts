import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { symbolCount } from "@/lib/code/inspect";
import { planCamera } from "@/world/camera";
import { constrain, frameInterior, frameRoom, orbitToPosition } from "@/world/framing";
import {
  FLOOR_PITCH,
  MAX_ROOMS_PER_FLOOR,
  ROOM_GAP,
  buildParts,
  layoutInterior,
  lotsInTheWay,
  roomCountOf,
  roomProps,
  roomSize,
  roomWorldCenter,
} from "@/world/interiorLayout";
import { TOWN, breadcrumb, buildNav, isValidTarget, parentOf, roomLabel, type FocusTarget } from "@/world/navigation";
import { useWorldStore } from "@/store/world";
import type { SymbolNode } from "@/types";
import { largeRepo, smallRepo } from "../fixtures/repos";

const FILE = "github:a/b@abc1234:src/x.ts";

function sym(name: string, kind: SymbolNode["symbolKind"], start: number, end: number, extra: Partial<SymbolNode> = {}): SymbolNode {
  return { kind: "symbol", id: `${FILE}#${name}@${start}`, name, symbolKind: kind, startLine: start, endLine: end, exported: false, ...extra };
}

function manyFunctions(n: number): SymbolNode[] {
  return Array.from({ length: n }, (_, i) => sym(`fn${i}`, "function", i * 10 + 1, i * 10 + 8, { params: ["a", "b", "c"].slice(0, i % 4), exported: i % 2 === 0 }));
}

const klass = sym("Store", "class", 1, 60, { children: [sym("Store.get", "method", 5, 12, { params: ["key"] }), sym("Store.set", "method", 14, 30, { params: ["key", "value"], doc: "Sets." })] });

describe("interior layout", () => {
  it("makes exactly one room per symbol, so the count matches the panel", () => {
    const symbols = [sym("a", "function", 1, 3), klass, sym("T", "type", 70, 72), sym("C", "constant", 74, 74)];
    const layout = layoutInterior(FILE, symbols, 80);
    expect(layout.rooms.length).toBe(symbolCount(symbols));
    expect(roomCountOf(layout)).toBe(symbolCount(symbols));
    expect(new Set(layout.rooms.map((r) => r.id)).size).toBe(layout.rooms.length);
    for (const r of layout.rooms) expect(r.symbolId).toBe(r.id);
  });

  it("puts a class and its methods on their own floor, and everything else on the top level", () => {
    const layout = layoutInterior(FILE, [sym("a", "function", 1, 3), klass, sym("b", "function", 90, 92)], 100);
    expect(layout.floors.map((f) => [f.label, f.roomCount])).toEqual([["Top level", 2], ["Store", 3]]);
    const classFloor = layout.rooms.filter((r) => r.floor === 1);
    expect(classFloor.map((r) => r.name)).toEqual(["Store", "Store.get", "Store.set"]);
    expect(classFloor[0].kind).toBe("class");
  });

  it("uses one open room when there are no symbols, or only the whole-file stand-in", () => {
    for (const symbols of [[], [sym("(file)", "function", 1, 40)]]) {
      const layout = layoutInterior(FILE, symbols, 40);
      expect(layout.rooms).toHaveLength(1);
      expect(layout.rooms[0]).toMatchObject({ kind: "open", name: "Whole file", startLine: 1, endLine: 40 });
      expect(roomCountOf(layout)).toBe(0);
      expect(layout.floors).toHaveLength(1);
    }
    expect(layoutInterior(FILE, [], 0).rooms[0].endLine).toBe(1);
  });

  it("is deterministic", () => {
    const symbols = [klass, ...manyFunctions(30)];
    expect(JSON.stringify(layoutInterior(FILE, symbols, 400))).toBe(JSON.stringify(layoutInterior(FILE, symbols, 400)));
  });

  it("never overlaps rooms, and keeps them inside the building", () => {
    const layout = layoutInterior(FILE, [klass, ...manyFunctions(120)], 2000);
    for (const f of layout.floors) {
      const rooms = layout.rooms.filter((r) => r.floor === f.index).sort((a, b) => a.x - b.x);
      expect(rooms.length).toBe(f.roomCount);
      expect(rooms.length).toBeLessThanOrEqual(MAX_ROOMS_PER_FLOOR);
      for (let i = 1; i < rooms.length; i++) {
        const gap = rooms[i].x - rooms[i].width / 2 - (rooms[i - 1].x + rooms[i - 1].width / 2);
        expect(gap).toBeGreaterThanOrEqual(ROOM_GAP - 0.011);
      }
      for (const r of rooms) {
        expect(Math.abs(r.x) + r.width / 2).toBeLessThanOrEqual(layout.bounds.width / 2);
        expect(Math.abs(r.z) + r.depth / 2).toBeLessThanOrEqual(layout.bounds.depth / 2);
        expect(r.y).toBe(f.index * FLOOR_PITCH);
      }
    }
  });

  it("keeps every box of the interior within its bounds", () => {
    const layout = layoutInterior(FILE, [klass, ...manyFunctions(50)], 600);
    const parts = buildParts(layout);
    for (const p of parts) {
      expect(Math.abs(p.position[0]) + p.scale[0] / 2).toBeLessThanOrEqual(layout.bounds.width / 2 + 0.01);
      expect(Math.abs(p.position[2]) + p.scale[2] / 2).toBeLessThanOrEqual(layout.bounds.depth / 2 + 0.01);
      expect(p.position[1] + p.scale[1] / 2).toBeLessThanOrEqual(layout.bounds.height + 0.01);
      expect(p.position[1] - p.scale[1] / 2).toBeGreaterThanOrEqual(-0.31);
      expect(p.color).toMatch(/^#[0-9a-f]{6}$/);
    }
    // Every room has a floor and walls, and only the shell is not clickable.
    layout.rooms.forEach((_, i) => {
      const kinds = parts.filter((p) => p.room === i).map((p) => p.kind);
      expect(kinds).toEqual(expect.arrayContaining(["slab", "back", "left", "window", "lamp"]));
    });
    expect(parts.filter((p) => p.room === -1).map((p) => p.kind)).toEqual(["foundation", "roof"]);
  });

  it("sizes rooms by length and keeps them in range", () => {
    expect(roomSize("a", 1).width).toBeGreaterThanOrEqual(3);
    const small = roomSize("same", 4);
    const big = roomSize("same", 400);
    expect(big.width * big.depth).toBeGreaterThan(small.width * small.depth);
    for (const lines of [1, 50, 5000, 1e6]) {
      const s = roomSize(`id${lines}`, lines);
      expect(s.width).toBeLessThanOrEqual(9 * 1.35 + 0.01);
      expect(s.depth).toBeGreaterThanOrEqual(2.4);
    }
    expect(roomSize("x", 30)).toEqual(roomSize("x", 30));
  });

  it("derives props from the symbol by the documented rules", () => {
    expect(roomProps({ exported: false }, 8)).toEqual({ windows: 1, desks: 0, shelves: 0, lamps: 1 });
    expect(roomProps({ exported: true, params: ["a", "b", "c", "d", "e", "f", "g"], doc: "x" }, 12)).toEqual({ windows: 2, desks: 3, shelves: 1, lamps: 1 });
    expect(roomProps({ exported: false, params: ["a"] }, 8).desks).toBe(1);
    expect(roomProps({ exported: false, params: ["a", "b", "c"] }, 8).desks).toBe(2);
    expect(roomProps({ exported: true, params: ["a", "b", "c", "d", "e", "f"] }, 3).desks).toBeLessThanOrEqual(1); // a tiny room has no space for more
  });

  it("handles 300 functions quickly, as a tall building of 8-room floors", () => {
    const symbols = manyFunctions(300);
    const t0 = performance.now();
    const layout = layoutInterior(FILE, symbols, 3000);
    const parts = buildParts(layout);
    const ms = performance.now() - t0;
    expect(layout.rooms).toHaveLength(300);
    expect(layout.floors).toHaveLength(Math.ceil(300 / MAX_ROOMS_PER_FLOOR));
    expect(layout.floors[0].label).toBe("Top level (1/38)");
    expect(parts.length).toBeLessThan(300 * 12);
    expect(ms).toBeLessThan(100);
  });
});

describe("making room in the town", () => {
  it("hides only buildings the interior would cut through", () => {
    const layout = layoutRepo(largeRepo());
    const entered = layout.lots[10];
    const interior = layoutInterior(entered.fileId, manyFunctions(40), 500);
    const hidden = lotsInTheWay(interior, entered, layout.lots);
    expect(hidden.has(entered.fileId)).toBe(false);
    for (const lot of layout.lots) {
      const overlaps = Math.abs(lot.x - entered.x) < interior.bounds.width / 2 + lot.width / 2 + 1 && Math.abs(lot.z - entered.z) < interior.bounds.depth / 2 + lot.length / 2 + 1;
      expect(hidden.has(lot.fileId)).toBe(overlaps && lot !== entered);
    }
    expect(hidden.size).toBeLessThan(layout.lots.length);
  });

  it("finds a room's world position", () => {
    const interior = layoutInterior(FILE, [sym("a", "function", 1, 3)], 5);
    const [x, y, z] = roomWorldCenter(interior.rooms[0], { x: 100, z: -50 });
    expect(x).toBeCloseTo(100 + interior.rooms[0].x);
    expect(z).toBeCloseTo(-50 + interior.rooms[0].z);
    expect(y).toBeGreaterThan(0);
  });
});

describe("room camera", () => {
  it("frames the whole interior and each room above the ground, in range", () => {
    const repo = largeRepo();
    const layout = layoutRepo(repo);
    const plan = planCamera(layout.bounds);
    const lot = layout.lots[3];
    const interior = layoutInterior(lot.fileId, [klass, ...manyFunctions(300)], 3000);
    for (const aspect of [0.5, 1.6]) {
      const poses = [frameInterior(interior, lot, plan, aspect), ...interior.rooms.filter((_, i) => i % 7 === 0).map((r) => frameRoom(r, lot, plan, aspect))];
      for (const o of poses) {
        expect(orbitToPosition(o)[1]).toBeGreaterThan(0);
        expect(o.distance).toBeGreaterThanOrEqual(plan.minDistance - 1e-9);
        expect(o.distance).toBeLessThanOrEqual(plan.maxDistance + 1e-9);
        expect(o.polar).toBeLessThanOrEqual(plan.maxPolarAngle + 1e-9);
        expect(constrain(o, plan)).toEqual(o);
      }
    }
  });
});

describe("room focus", () => {
  const nav = buildNav(layoutRepo(smallRepo()), "acme/town")!;
  const file = [...nav.lotDistrict.keys()][0];
  const room: FocusTarget = { kind: "room", id: `${file}#fn@3`, fileId: file };

  it("climbs room to building to district to town, and shows the room in the breadcrumb", () => {
    expect(parentOf(nav, room)).toEqual({ kind: "building", id: file });
    const crumbs = breadcrumb(nav, room);
    expect(crumbs.at(-1)).toEqual({ label: "fn", target: room });
    expect(crumbs.at(-2)?.target).toEqual({ kind: "building", id: file });
    expect(crumbs.map((c) => c.label).length).toBeGreaterThanOrEqual(3);
  });

  it("validates rooms by their file", () => {
    expect(isValidTarget(nav, room)).toBe(true);
    expect(isValidTarget(nav, { kind: "room", id: "other#x", fileId: file })).toBe(false);
    expect(isValidTarget(nav, { kind: "room", id: "ghost#x", fileId: "ghost" })).toBe(false);
  });

  it("labels rooms", () => {
    expect(roomLabel(`${file}#Store.get@5`)).toBe("Store.get");
    expect(roomLabel(`${file}#(file)@1`)).toBe("whole file");
    expect(roomLabel(`${file}#open`)).toBe("whole file");
  });

  it("selects the room's symbol in the store, and clears it on the way up", () => {
    useWorldStore.getState().reset();
    useWorldStore.getState().setNav(nav);
    useWorldStore.getState().focusOn(room);
    expect(useWorldStore.getState()).toMatchObject({ zoomLevel: "room", focusId: room.id, selectedSymbolId: room.id });
    useWorldStore.getState().goUp();
    expect(useWorldStore.getState()).toMatchObject({ zoomLevel: "building", selectedSymbolId: null });
    useWorldStore.getState().goUp();
    useWorldStore.getState().goUp();
    useWorldStore.getState().goUp();
    expect(useWorldStore.getState().focus).toEqual(TOWN);
  });
});
