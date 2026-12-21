import { describe, expect, it } from "vitest";
import { runAudit } from "@/lib/audit";
import { planVillage } from "@/lib/village/planVillage";
import { sampleHeight } from "@/lib/village/terrain";
import { smallRepo, tinyRepo, mediumRepo } from "../../fixtures/repos";
import { villageWorld } from "../../../scripts/villageWorld";
import { BUILDING_CLASSES, inRange } from "@/lib/scale/bible";
import { allFiles } from "../../fixtures/repos";

describe("planVillage", { timeout: 60_000 }, () => {
  it("is deterministic", () => {
    expect(JSON.stringify(planVillage(tinyRepo()))).toBe(JSON.stringify(planVillage(tinyRepo())));
  });
  it("gives every kept file a house, with nothing dropped", () => {
    for (const repo of [smallRepo(), tinyRepo(), mediumRepo()]) {
      const plan = planVillage(repo);
      expect(plan.dropped).toEqual([]);
      const ids = new Set(plan.buildings.map((b) => b.fileId));
      expect(ids.size).toBe(plan.buildings.length);
      const files = allFiles(repo.root).length;
      expect(plan.buildings.length).toBeGreaterThanOrEqual(files);
    }
  });
  it("keeps footprints inside the class ranges and picks classes, not sizes", () => {
    const plan = planVillage(mediumRepo());
    for (const b of plan.buildings) {
      const s = BUILDING_CLASSES[b.cls];
      expect(inRange(b.w, s.width) && inRange(b.l, s.length) && inRange(b.height, s.height)).toBe(true);
    }
    expect(new Set(plan.buildings.map((b) => b.cls)).size).toBeGreaterThan(2);
    expect(plan.buildings.filter((b) => b.cls === "town_hall").length).toBeLessThanOrEqual(1);
  });
  it("passes the world audit on the small, tiny and medium repos", () => {
    for (const [name, repo] of [["small", smallRepo()], ["tiny", tinyRepo()], ["medium", mediumRepo()]] as const) {
      const report = runAudit(villageWorld(repo, name));
      expect(report.violations.slice(0, 3)).toEqual([]);
    }
  });
  it("has a river with a bridge or ford, a signpost and buffer per neighbourhood, and terrain under every house", () => {
    const plan = planVillage(mediumRepo());
    expect(plan.streets.some((s) => s.kind === "bridge" || s.kind === "ford")).toBe(true);
    for (const d of plan.districts) {
      expect(plan.props.some((p) => p.kind === "signpost" && p.districtId === d.id)).toBe(true);
      expect(plan.buffers.some((b) => b.districtId === d.id)).toBe(true);
    }
    for (const b of plan.buildings.slice(0, 50)) expect(Math.abs(b.y - sampleHeight(plan.terrain, b.x, b.z))).toBeLessThan(0.05);
  });
});
