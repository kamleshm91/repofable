import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { animalPose, residentsFor, walkerProgress } from "@/world/life";
import { buildRoadGraph, shortestRoute } from "@/world/roadGraph";
import { doorStep, planRegulars, planTrips, townsfolk } from "@/world/walk/tripPlan";
import { planVendors } from "@/world/walk/vendorPlan";
import type { LayoutModel } from "@/types";
import { largeRepo, mediumRepo } from "../fixtures/repos";

/** Import links made up for the test: each file imports the files two and five places after it (the fixtures carry no scan). */
function fakeLinks(layout: LayoutModel) {
  const ids = layout.lots.map((l) => l.fileId).sort();
  return new Map(ids.map((id, i) => [id, { out: [ids[(i + 2) % ids.length], ids[(i + 5) % ids.length]] }] as const));
}

const inLot = (l: LayoutModel["lots"][number], x: number, z: number, pad: number) => {
  const dx = x - l.x;
  const dz = z - l.z;
  const c = Math.cos(l.rotationY);
  const s = Math.sin(l.rotationY);
  return Math.abs(dx * c - dz * s) < l.width / 2 - pad && Math.abs(dx * s + dz * c) < l.length / 2 - pad;
};

// D-093: some townspeople set off on errands the repo gives them: to a file their file imports, a neighbour, or a stall.
describe("trips with a purpose", () => {
  it("shortestRoute follows the streets between two points and is no longer than any other way", () => {
    const roads = [
      { id: "a", kind: "street" as const, width: 8, points: [{ x: 0, z: 0 }, { x: 100, z: 0 }] },
      { id: "b", kind: "street" as const, width: 8, points: [{ x: 100, z: 0 }, { x: 100, z: 100 }] },
      { id: "c", kind: "street" as const, width: 8, points: [{ x: 0, z: 0 }, { x: 0, z: 100 }, { x: 100, z: 100 }] },
    ];
    const g = buildRoadGraph(roads);
    const r = shortestRoute(g, { x: 20, z: -5 }, { x: 105, z: 30 })!;
    expect(r).not.toBeNull();
    // Along a (80) then up b (30), not round by c.
    expect(r.length).toBeCloseTo(110, 0);
    expect(r.points[0]).toEqual({ x: 20, z: 0 });
    expect(r.points[r.points.length - 1]).toEqual({ x: 100, z: 30 });
  });

  for (const [name, make] of [["medium", mediumRepo], ["large", largeRepo]] as const) {
    const layout = layoutRepo(make());
    const links = fakeLinks(layout);
    const count = residentsFor(layout.lots);
    const folk = townsfolk(layout, links, 3000);
    const errands = folk.filter((a) => a.purpose);

    it(`${name}: errands run between the doors of files that import each other, and to stalls`, () => {
      // The town's own walkers, plus each stall's regular customer (D-121).
      const regulars = planRegulars(layout, planVendors(layout, 3000));
      expect(folk.filter((a) => !a.id.startsWith("customer:")).length).toBe(count);
      expect(folk.filter((a) => a.id.startsWith("customer:")).length).toBeLessThanOrEqual(regulars.length);
      expect(errands.filter((a) => a.purpose === "import").length).toBeGreaterThan(2);
      const doors = new Map(layout.lots.map((l) => [l.fileId, doorStep(l)] as const));
      const trips = [...planTrips(layout, links, planVendors(layout, 3000), count), ...regulars];
      for (const t of trips.filter((x) => x.purpose === "import")) {
        const [from, to] = t.id.slice(5).split(">");
        expect(links.get(from)!.out).toContain(to);
        expect(t.from).toEqual(doors.get(from));
        expect(t.to).toEqual(doors.get(to));
      }
      for (const a of errands) {
        const trip = trips.find((t) => Math.hypot(t.from.x - a.path[0].x, t.from.z - a.path[0].z) < 1e-6 && Math.hypot(t.to.x - a.path[a.path.length - 1].x, t.to.z - a.path[a.path.length - 1].z) < 1e-6);
        expect(trip, a.id).toBeDefined();
      }
    });

    it(`${name}: an errand never cuts through a house other than its own two`, () => {
      for (const a of errands) {
        const e0 = a.path[0];
        const e1 = a.path[a.path.length - 1];
        const xs = a.path.map((p) => p.x);
        const zs = a.path.map((p) => p.z);
        const [x0, x1, z0, z1] = [Math.min(...xs) - 30, Math.max(...xs) + 30, Math.min(...zs) - 30, Math.max(...zs) + 30];
        const others = layout.lots.filter((l) => l.x > x0 && l.x < x1 && l.z > z0 && l.z < z1 && !inLot(l, e0.x, e0.z, -0.5) && !inLot(l, e1.x, e1.z, -0.5));
        for (let i = 1; i < a.path.length; i++) {
          const p = a.path[i - 1];
          const q = a.path[i];
          const len = Math.hypot(q.x - p.x, q.z - p.z);
          for (let k = 0; k <= Math.ceil(len / 0.5); k++) {
            const t = len === 0 ? 0 : Math.min(1, (k * 0.5) / len);
            const x = p.x + (q.x - p.x) * t;
            const z = p.z + (q.z - p.z) * t;
            expect(others.some((l) => inLot(l, x, z, 0.3)), `${a.id} at ${x.toFixed(1)},${z.toFixed(1)}`).toBe(false);
          }
        }
      }
    });

    it(`${name}: they pause at each end before walking back`, () => {
      let paused = 0;
      for (const a of errands) {
        expect(a.dwell).toBeGreaterThan(0);
        for (let t = 0; t < 400; t += 0.5) {
          const { s, moving } = walkerProgress(a, t);
          if (!moving && (s < 1e-3 || s > a.length - 1e-3)) paused++;
          animalPose(a, t);
        }
      }
      expect(paused).toBeGreaterThan(0);
    });

    it(`${name}: the same repo and links give the same errands`, () => {
      const again = townsfolk({ ...layout, lots: layout.lots }, fakeLinks(layout), 3000);
      expect(again.map((a) => [a.id, a.purpose, a.length.toFixed(3)])).toEqual(folk.map((a) => [a.id, a.purpose, a.length.toFixed(3)]));
    });
  }

  it("without import links, folk call on neighbours in their own folder", () => {
    const layout = layoutRepo(mediumRepo());
    const trips = planTrips(layout, null, [], 30);
    expect(trips.length).toBeGreaterThan(0);
    const folder = new Map(layout.lots.map((l) => [l.fileId, l.folderId] as const));
    for (const t of trips) {
      expect(t.purpose).toBe("neighbour");
      const [a, b] = t.id.slice(5).split(">");
      expect(folder.get(a)).toBe(folder.get(b));
    }
  });
});
