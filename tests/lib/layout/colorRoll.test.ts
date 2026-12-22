import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { districtSignature } from "@/lib/layout/colorRoll";
import { bannedReason } from "@/lib/audit/palette";
import { largeRepo, mediumRepo } from "../../fixtures/repos";

describe("building colors (style brief defect 2)", () => {
  const layouts = [layoutRepo(mediumRepo()), layoutRepo(largeRepo())];
  it("never uses khaki, olive or black", () => {
    for (const l of layouts) for (const lot of l.lots) for (const c of [lot.style.wallColor, lot.style.roofColor, lot.style.accentColor]) expect(bannedReason(c)).toBeNull();
  });
  it("no two houses within 24 units share both roof and wall", () => {
    for (const l of layouts) {
      let clashes = 0;
      for (let i = 0; i < l.lots.length; i++) {
        for (let j = i + 1; j < l.lots.length; j++) {
          const a = l.lots[i];
          const b = l.lots[j];
          if (Math.abs(a.x - b.x) > 24 || Math.abs(a.z - b.z) > 24) continue;
          if (Math.hypot(a.x - b.x, a.z - b.z) < 24 && a.style.roofColor === b.style.roofColor && a.style.wallColor === b.style.wallColor) clashes++;
        }
      }
      expect(clashes).toBe(0);
    }
  });
  it("uses the whole palette, not one muddy tone", () => {
    const l = layouts[1];
    expect(new Set(l.lots.map((x) => x.style.roofColor)).size).toBeGreaterThanOrEqual(5);
    expect(new Set(l.lots.map((x) => x.style.wallColor)).size).toBeGreaterThanOrEqual(5);
  });
  it("a district's signature is stable", () => {
    expect(districtSignature("docs")).toBe(districtSignature("docs"));
  });
});
