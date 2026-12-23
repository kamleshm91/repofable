import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { COURT_MIN_ITEMS, LANE_WIDTH, planCourts, VERGE, type CourtItem, type CourtPlan } from "@/lib/layout/courts";
import { hash32 } from "@/lib/layout/random";
import type { LayoutModel } from "@/types";
import { townStreets } from "@/world/streetNetwork";
import { largeRepo, mediumRepo } from "../../fixtures/repos";
import { blob, META } from "../../fixtures/trees";
import { buildRepoModel } from "@/lib/model/buildRepoModel";

const EPS = 1e-6;
/** Houses of seeded, varied sizes (lot sides about 6 to 16), ids in path order. */
const items = (n: number, seed = "s"): CourtItem[] =>
  Array.from({ length: n }, (_, i) => {
    const side = 6 + (hash32(`${seed}${i}`) / 4294967296) * 10;
    return { id: `f${String(i).padStart(4, "0")}`, need: side * side };
  });

/** The lane strips of a plan, as rectangles in the block's frame. */
const strips = (plan: CourtPlan) =>
  plan.lanes.map((l) => ({
    x0: Math.min(l.a.x, l.b.x) - (l.a.x === l.b.x ? LANE_WIDTH / 2 : 0),
    x1: Math.max(l.a.x, l.b.x) + (l.a.x === l.b.x ? LANE_WIDTH / 2 : 0),
    y0: Math.min(l.a.y, l.b.y) - (l.a.y === l.b.y ? LANE_WIDTH / 2 : 0),
    y1: Math.max(l.a.y, l.b.y) + (l.a.y === l.b.y ? LANE_WIDTH / 2 : 0),
  }));
const overlap = (a: { x0: number; x1: number; y0: number; y1: number }, b: typeof a) =>
  Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > EPS && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > EPS;

describe("courts (D-102)", () => {
  it("leaves a folder with only a few houses to the treemap", () => {
    expect(planCourts(items(COURT_MIN_ITEMS - 1), 100, 100, 5, "x")).toBeNull();
    expect(planCourts(items(COURT_MIN_ITEMS), 100, 100, 5, "x")).not.toBeNull();
  });

  it.each([
    [40, 200, 160],
    [144, 160, 160],
    [144, 260, 110],
    [144, 110, 260],
    [230, 330, 320],
  ])("%i houses in %i x %i: one plot each, inside the block, off the lanes, never overlapping", (n, w, d) => {
    const list = items(n, `${n}`);
    const plan = planCourts(list, w, d, 5, "seed") as CourtPlan;
    expect(plan.cells.map((c) => c.id).sort()).toEqual(list.map((i) => i.id).sort());
    const lanes = strips(plan);
    for (const c of plan.cells) {
      expect(c.x0).toBeGreaterThanOrEqual(-EPS);
      expect(c.y0).toBeGreaterThanOrEqual(-EPS);
      expect(c.x1).toBeLessThanOrEqual(w + EPS);
      expect(c.y1).toBeLessThanOrEqual(d + EPS);
      expect(c.x1 > c.x0 && c.y1 > c.y0).toBe(true);
      for (const l of lanes) expect(overlap(c, l), `${c.id} on a lane`).toBe(false);
    }
    for (let i = 0; i < plan.cells.length; i++)
      for (let j = i + 1; j < plan.cells.length; j++) expect(overlap(plan.cells[i], plan.cells[j])).toBe(false);
  });

  it("puts every door on a front garden: along a lane or along the block's edge (where its street runs)", () => {
    for (const [n, w, d] of [[60, 180, 180], [144, 200, 240], [230, 330, 320]]) {
      const plan = planCourts(items(n, `f${n}`), w, d, 5, "seed") as CourtPlan;
      // A lane's edge, then its front-garden verge.
      const room = LANE_WIDTH / 2 + VERGE;
      const fronts = [VERGE, d - VERGE, ...plan.lanes.filter((l) => l.a.y === l.b.y).flatMap((l) => [l.a.y - room, l.a.y + room])];
      for (const c of plan.cells) {
        const front = c.facing === "north" ? c.y0 : c.y1;
        expect(fronts.some((f) => Math.abs(f - front) < 1e-6), `${c.id} faces ${c.facing} onto nothing`).toBe(true);
      }
    }
  });

  it("runs every lane on to the street round the block, and staggers cross lanes from band to band", () => {
    const plan = planCourts(items(230, "big"), 330, 320, 5, "seed") as CourtPlan;
    const lanes = plan.lanes.filter((l) => l.id.startsWith("lane-"));
    const cross = plan.lanes.filter((l) => l.id.startsWith("cross-"));
    expect(lanes.length).toBeGreaterThan(1);
    expect(cross.length).toBeGreaterThan(1);
    for (const l of lanes) expect([l.a.x, l.b.x]).toEqual([-5, 335]);
    // Cross lanes of neighbouring bands do not continue each other in one straight line.
    const xs = new Map<number, number[]>();
    for (const c of cross) {
      const band = Number(c.id.split("-")[1]);
      xs.set(band, [...(xs.get(band) ?? []), c.a.x]);
    }
    let straight = 0;
    for (const [band, list] of xs) for (const x of list) if ((xs.get(band + 1) ?? []).some((y) => Math.abs(x - y) < 1)) straight++;
    expect(straight).toBe(0);
  });

  it("is deterministic and gives plots that hold their houses", () => {
    const list = items(144, "fit");
    const a = planCourts(list, 200, 200, 5, "seed");
    expect(planCourts(list, 200, 200, 5, "seed")).toEqual(a);
    const sides = new Map(list.map((i) => [i.id, Math.sqrt(i.need)]));
    const fits = (a as CourtPlan).cells.map((c) => Math.min(c.x1 - c.x0, c.y1 - c.y0) / (sides.get(c.id) as number)).sort((p, q) => p - q);
    expect(fits[Math.floor(fits.length * 0.05)]).toBeGreaterThan(0.8);
  });
});

/** Distance from each house's door to the nearest street's edge. */
function doorDistances(layout: LayoutModel): number[] {
  const streets = townStreets(layout);
  return layout.lots.map((l) => {
    const door = { x: l.x + Math.sin(l.rotationY) * (l.length / 2), z: l.z + Math.cos(l.rotationY) * (l.length / 2) };
    let best = Infinity;
    for (const r of streets)
      for (let i = 1; i < r.points.length; i++) {
        const a = r.points[i - 1];
        const b = r.points[i];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((door.x - a.x) * dx + (door.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        best = Math.min(best, Math.hypot(door.x - a.x - t * dx, door.z - a.z - t * dz) - r.width / 2);
      }
    return Math.max(0, best);
  });
}

describe("courts in the town", () => {
  it.each([
    ["medium", mediumRepo],
    ["large", largeRepo],
  ])("%s: nearly every door is a few steps from a street", (_n, make) => {
    const d = doorDistances(layoutRepo(make(), { aspect: 1470 / 800 })).sort((a, b) => a - b);
    // A front garden (VERGE) and a house standing a little back on its plot: a few steps.
    expect(d[Math.floor(d.length * 0.5)]).toBeLessThan(6);
    // 0.085: the medium town's neighbourhood square (D-111) reflows the town and leaves 3 more of its 500 doors (8.0%, from 7.4%) far
    // from a street, none of them by a square.
    expect(d.filter((v) => v > 15).length / d.length).toBeLessThan(0.085);
  });

  it("gives one big flat folder lanes of its own, named roads in the layout, clear of every house", () => {
    const paths = Array.from({ length: 150 }, (_, i) => blob(`assets/models/model_${String(i).padStart(3, "0")}.glb`, 2000 + ((i * 7919) % 40000)));
    const layout = layoutRepo(buildRepoModel([...paths, blob("src/index.ts", 3000)], META));
    const lanes = layout.roads.filter((r) => r.id.includes("assets/models/#lane-") || r.id.includes("assets/models/#cross-"));
    expect(lanes.length).toBeGreaterThan(3);
    for (const r of lanes) {
      expect(r.width).toBe(LANE_WIDTH);
      const [a, b] = r.points;
      const x0 = Math.min(a.x, b.x) - (a.x === b.x ? LANE_WIDTH / 2 : 0);
      const x1 = Math.max(a.x, b.x) + (a.x === b.x ? LANE_WIDTH / 2 : 0);
      const z0 = Math.min(a.z, b.z) - (a.z === b.z ? LANE_WIDTH / 2 : 0);
      const z1 = Math.max(a.z, b.z) + (a.z === b.z ? LANE_WIDTH / 2 : 0);
      for (const l of layout.lots) {
        const ox = Math.min(x1, l.x + l.width / 2) - Math.max(x0, l.x - l.width / 2);
        const oz = Math.min(z1, l.z + l.length / 2) - Math.max(z0, l.z - l.length / 2);
        expect(ox > 1e-3 && oz > 1e-3, `${r.id} runs through ${l.fileId}`).toBe(false);
      }
    }
  });
});
