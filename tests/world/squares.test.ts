import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { squareCountFor } from "@/lib/layout/layoutRepo";
import { planMarkets } from "@/world/marketPlan";
import { inSquareField, squaresOf } from "@/world/plazaShape";
import { townStreets } from "@/world/streetNetwork";
import { cappedRepo, hugeRepo, largeRepo, mediumRepo, smallRepo, tinyRepo } from "../fixtures/repos";

// D-111: a bigger town has neighbourhood squares as well as its market square.
describe("several squares", () => {
  it("grows from one square to four with the town", () => {
    expect(squareCountFor(20)).toBe(1);
    expect(squareCountFor(149)).toBe(1);
    expect(squareCountFor(150)).toBe(2);
    expect(squareCountFor(550)).toBe(3);
    expect(squareCountFor(950)).toBe(4);
    expect(squareCountFor(50000)).toBe(4);
    expect(squaresOf(layoutRepo(tinyRepo()))).toHaveLength(1);
    expect(squaresOf(layoutRepo(smallRepo()))).toHaveLength(1);
    expect(squaresOf(layoutRepo(mediumRepo())).length).toBeGreaterThanOrEqual(2);
    expect(squaresOf(layoutRepo(largeRepo())).length).toBeGreaterThanOrEqual(3);
  });

  for (const [name, make] of [["medium", mediumRepo], ["large", largeRepo], ["capped", cappedRepo], ["huge", hugeRepo]] as const) {
    const layout = layoutRepo(make());
    const squares = squaresOf(layout);

    it(`${name}: the market square comes first; each neighbourhood square belongs to its own folder`, () => {
      expect(squares[0].id).toBe(`${layout.repoId}:square`);
      expect(squares[0].refId).toBeUndefined();
      const hosts = squares.slice(1).map((q) => q.refId);
      expect(new Set(hosts).size).toBe(hosts.length);
      for (const h of hosts) expect(layout.districts.some((d) => d.folderId === h)).toBe(true);
    });

    it(`${name}: every field is clear of houses and of the other fields, with streets round it, and squares are spread out`, () => {
      for (const q of squares) {
        expect(q.width).toBeGreaterThan(20);
        for (const l of layout.lots) {
          const ox = Math.min(q.x + q.width! / 2, l.x + l.width / 2) - Math.max(q.x - q.width! / 2, l.x - l.width / 2);
          const oz = Math.min(q.z + q.length! / 2, l.z + l.length / 2) - Math.max(q.z - q.length! / 2, l.z - l.length / 2);
          expect(ox > 1e-3 && oz > 1e-3, `${l.fileId} in ${q.id}`).toBe(false);
        }
        for (const o of squares) if (o !== q) expect(Math.hypot(o.x - q.x, o.z - q.z)).toBeGreaterThan(Math.hypot(layout.bounds.width, layout.bounds.depth) * 0.15);
        // A street beside each side of the field, unless the side is on the town's edge.
        const streets = townStreets(layout).filter((r) => r.kind === "street");
        const near = (x: number, z: number) => streets.some((r) => r.points.some((p, i) => i > 0 && distToSeg(x, z, r.points[i - 1], p) < r.width / 2 + 1));
        const hw = q.width! / 2 + 2;
        const hd = q.length! / 2 + 2;
        for (const [x, z] of [[q.x + hw, q.z], [q.x - hw, q.z], [q.x, q.z + hd], [q.x, q.z - hd]]) {
          const edge = Math.abs(x) > layout.bounds.width / 2 - 3 || Math.abs(z) > layout.bounds.depth / 2 - 3;
          if (!edge) expect(near(x, z), `${q.id} side at ${x},${z}`).toBe(true);
        }
      }
    });

    it(`${name}: every square has its own plan; a neighbourhood square sells its own folder's wares and is named for it`, () => {
      const plans = planMarkets(layout);
      expect(plans).toHaveLength(squares.length);
      expect(plans[0].main).toBe(true);
      expect(plans[0].name).toBe("Market square");
      plans.slice(1).forEach((p, i) => {
        const host = layout.districts.find((d) => d.folderId === squares[i + 1].refId)!;
        expect(p.main).toBe(false);
        expect(p.name).toMatch(/ Square$/);
        expect(p.stalls.length).toBeGreaterThan(0);
        for (const s of p.stalls) expect(s.folderId.startsWith(host.folderId)).toBe(true);
        expect(inSquareField(layout, p.x, p.z, 0)).toBe(true);
      });
    });
  }

  it("is the same town every time", () => {
    expect(JSON.stringify(squaresOf(layoutRepo(largeRepo())))).toBe(JSON.stringify(squaresOf(layoutRepo(largeRepo()))));
  });
});

function distToSeg(x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }): number {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - a.x - ex * t, z - a.z - ez * t);
}
