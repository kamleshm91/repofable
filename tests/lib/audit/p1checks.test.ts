import { describe, expect, it } from "vitest";
import { runAudit } from "@/lib/audit";
import type { AuditWorld } from "@/lib/audit";
import { planTown } from "@/lib/town/planTown";
import { buildTerrainField } from "@/lib/town/heightfield";
import { tinyRepo } from "../../fixtures/repos";
import { townWorld } from "../../../scripts/townWorld";

/** Mutation tests: each breaks one rule on a good plan and the audit must name it. */
const base = () => townWorld(tinyRepo(), "mut");
const checkOf = (w: AuditWorld, id: string) => runAudit(w).violations.filter((v) => v.check === id);

describe("P1 audit checks bite", () => {
  it("the unmodified plan is clean", () => {
    expect(runAudit(base()).violations).toEqual([]);
  });

  it("flags two houses whose roofs intersect (footprints 0.6 m apart, overhang 0.5 m each)", () => {
    const w = base();
    const a = w.buildings[0];
    const b = w.buildings[1];
    // slide b beside a with a 0.6 m gap along a's local x: walls are apart but the roofs (1 m of overhang in total) meet
    const c = Math.cos(a.rotationY);
    const s = Math.sin(a.rotationY);
    const d = a.w / 2 + b.w / 2 + 0.6;
    b.x = a.x + c * d;
    b.z = a.z - s * d;
    b.rotationY = a.rotationY;
    expect(checkOf(w, "roof-overlap").length).toBeGreaterThan(0);
    expect(checkOf(w, "building-building")).toEqual([]);
  });

  it("flags a bush in front of the door", () => {
    const w = base();
    const g = w.garden!.find((x) => x.kind === "bush")!;
    const b = w.buildings.find((x) => x.id === g.buildingId)!;
    g.x = b.x + Math.sin(b.rotationY) * (b.l / 2 + 1.5);
    g.z = b.z + Math.cos(b.rotationY) * (b.l / 2 + 1.5);
    expect(checkOf(w, "garden").length).toBeGreaterThan(0);
  });

  it("flags a garden piece against a fence line", () => {
    const w = base();
    const g = w.garden!.find((x) => x.kind === "bush" || x.kind === "flowerbed")!;
    const f = w.fences!.find((x) => x.plotId === g.plotId)!;
    g.x = f.pts[2].x;
    g.z = f.pts[2].z;
    expect(checkOf(w, "garden").length).toBeGreaterThan(0);
  });

  it("flags a fence stub and an open boundary", () => {
    const w = base();
    const f = w.fences![0];
    f.pts = f.pts.slice(0, 3); // chain no longer runs round the plot
    expect(checkOf(w, "fence").length).toBeGreaterThan(0);
  });

  it("flags a gate that is off the door path", () => {
    const w = base();
    const f = w.fences![0];
    f.gate = { ...f.gate, x: f.gate.x + 1.5 };
    expect(checkOf(w, "fence").length).toBeGreaterThan(0);
  });

  it("flags plots that overlap and a house that leaves its side clearance", () => {
    const w = base();
    w.plots![1].x = w.plots![0].x;
    w.plots![1].z = w.plots![0].z;
    expect(checkOf(w, "plot-fit").length).toBeGreaterThan(0);
    const w2 = base();
    w2.buildings[0].w += 2; // house widened into its 2 m side yards
    expect(checkOf(w2, "plot-fit").length).toBeGreaterThan(0);
  });

  it("flags a street steeper than 12 percent that is not marked as stairs, and a house on a slope", () => {
    const w = base();
    const plan = planTown(tinyRepo());
    const field = buildTerrainField(plan);
    w.terrain = { heightAt: (x, z) => field.heightAt(x, z) + x * 0.3, dominantAt: field.dominantAt };
    expect(checkOf(w, "terrain").length).toBeGreaterThan(0);
  });
});

describe("terrain field", () => {
  const plan = planTown(tinyRepo());
  const field = buildTerrainField(plan);
  it("paints every street center as road or cobble and the beach as sand", () => {
    for (const e of plan.edges) expect(["road", "cobble"]).toContain(field.dominantAt((e.pa.x + e.pb.x) / 2, (e.pa.z + e.pb.z) / 2));
    expect(["sand", "wetSand"]).toContain(field.dominantAt(0, plan.coast.promenadeZ + 20));
  });
  it("keeps splat weights summing to 255", () => {
    for (let k = 0; k < field.splat.length; k += 8 * 997) {
      let s = 0;
      for (let c = 0; c < 8; c++) s += field.splat[k + c];
      expect(s).toBe(255);
    }
  });
  it("is deterministic", () => {
    const again = buildTerrainField(planTown(tinyRepo()));
    expect(Array.from(again.heights.slice(0, 500))).toEqual(Array.from(field.heights.slice(0, 500)));
  });
});

describe("hill and plaza", () => {
  it("puts stairs on the steep streets above the plaza and none on the beach side", () => {
    const plan = planTown(tinyRepo());
    const plazaZ = plan.plaza.cz;
    const stairs = plan.edges.filter((e) => e.stairs);
    expect(stairs.length).toBeGreaterThan(0);
    for (const e of stairs) expect(Math.max(e.pa.z, e.pb.z)).toBeLessThanOrEqual(plazaZ + 1);
  });
});
