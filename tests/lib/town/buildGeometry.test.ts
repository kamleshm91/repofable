import { describe, expect, it } from "vitest";
import { buildTower, buildTown, newMesh } from "@/lib/town/buildGeometry";
import { buildTerrainField } from "@/lib/town/heightfield";
import { planTown } from "@/lib/town/planTown";
import { tinyRepo } from "../../fixtures/repos";

describe("procedural houses", () => {
  const plan = planTown(tinyRepo());
  const field = buildTerrainField(plan);
  const town = buildTown(plan, field.heightAt);
  it("is deterministic", () => {
    const again = buildTown(planTown(tinyRepo()), buildTerrainField(planTown(tinyRepo())).heightAt);
    expect(again.walls.pos).toEqual(town.walls.pos);
    expect(again.roofs.pos).toEqual(town.roofs.pos);
  });
  it("has valid indices and one normal per vertex in every mesh", () => {
    for (const m of [town.walls, town.roofs, town.trim, town.glass]) {
      const n = m.pos.length / 3;
      expect(m.nor.length).toBe(m.pos.length);
      expect(m.uv.length).toBe(n * 2);
      expect(m.glow.length).toBe(n);
      expect(Math.max(...m.idx)).toBeLessThan(n);
      expect(m.pos.every(Number.isFinite)).toBe(true);
    }
  });
  it("puts every chimney ON its roof: the base is below the roof surface and the top above it", () => {
    expect(town.chimneys.length).toBeGreaterThan(0);
    for (const c of town.chimneys) {
      expect(c.baseY).toBeLessThan(c.roofY - 0.3);
      expect(c.topY).toBeGreaterThan(c.roofY + 0.5);
    }
  });
  it("gives windows with different switch-on hours", () => {
    const g = new Set(town.glass.glow.map((v) => Math.round(v * 10)));
    expect(g.size).toBeGreaterThan(5);
    expect(town.windows).toBeGreaterThan(plan.buildings.length);
  });
});

describe("building kit v2", () => {
  const files = Array.from({ length: 80 }, (_, i) => ({
    kind: "file", id: `f${i}`, path: `src/d${i % 5}/f${i}.ts`, name: `f${i}.ts`, ext: "ts", language: "typescript", bytes: 500 + i * 130, sha: "x", loc: 20 + i * 9, parseStatus: "parsed",
  }));
  const repo = { id: "o/kit", source: { owner: "o", name: "kit", url: "https://github.com/o/kit", sha: "s", ref: null }, stats: { fileCount: 80, folderCount: 1 }, root: { kind: "folder", id: "root", path: "", name: "kit", children: files } };
  const plan = planTown(repo as unknown as Parameters<typeof planTown>[0]);
  const field = buildTerrainField(plan);

  it("keeps every vertex of every house (porch, balcony, dormer, flower boxes) inside its own plot", () => {
    const plotOf = new Map(plan.plots.map((p) => [p.buildingId, p]));
    let checked = 0;
    for (const b of plan.buildings) {
      if (b.cls === "town_hall") continue;
      const plot = plotOf.get(b.id);
      if (!plot) continue;
      const one = buildTown({ ...plan, buildings: [b] }, field.heightAt);
      const s = Math.sin(plot.rotationY);
      const c = Math.cos(plot.rotationY);
      for (const m of [one.walls, one.roofs, one.trim, one.glass])
        for (let i = 0; i < m.pos.length; i += 3) {
          const dx = m.pos[i] - plot.x;
          const dz = m.pos[i + 2] - plot.z;
          const lx = dx * c - dz * s;
          const lz = dx * s + dz * c;
          expect(Math.abs(lx)).toBeLessThanOrEqual(plot.w / 2 + 0.01);
          expect(Math.abs(lz)).toBeLessThanOrEqual(plot.l / 2 + 0.01);
        }
      checked++;
    }
    expect(checked).toBeGreaterThan(40);
  });

  it("gives houses visibly different silhouettes: the trim triangle count varies a lot between houses", () => {
    const sizes = new Set<number>();
    for (const b of plan.buildings.slice(0, 40)) sizes.add(buildTown({ ...plan, buildings: [b] }, field.heightAt).trim.idx.length);
    expect(sizes.size).toBeGreaterThan(8);
  });

  it("gives the bell tower four clock faces, stringcourses and quoins (at least 23 trim boxes)", () => {
    const hall = plan.buildings.find((b) => b.cls === "town_hall")!;
    const out = { walls: newMesh(), roofs: newMesh(), trim: newMesh(), glass: newMesh(), windows: 0, chimneys: [] };
    buildTower(hall, 0, out);
    expect(out.trim.idx.length / 36).toBeGreaterThanOrEqual(23);
  });
});
