import { describe, expect, it } from "vitest";
import { bannedReason, hexToHsl, scanColors } from "@/lib/audit/palette";
import { LOOKDEV } from "@/world/lookdev";
import { PALETTE } from "@/world/palette";
import { lookAt } from "@/world/daynight";

describe("palette rules", () => {
  it("bans khaki, olive and black but not plaster or saturated colors", () => {
    expect(bannedReason("#8a7c35")).toBe("khaki or olive");
    expect(bannedReason("#000000")).toBe("pure black");
    expect(bannedReason("#E0402C")).toBeNull();
    expect(bannedReason("#FBF0D9")).toBeNull();
    expect(bannedReason("#FFCC1F")).toBeNull(); // saturated yellow is mustard, not khaki
  });
  it("converts hex to hsl", () => {
    expect(hexToHsl("#ff0000")).toEqual({ h: 0, s: 1, l: 0.5 });
  });
  it("reports each bad color once", () => {
    expect(scanColors("x", ["#000000", "#000000", "#E0402C"])).toHaveLength(1);
  });
  it("the look-dev palette passes its own scan", () => {
    const all = [...PALETTE.wallPastels, ...PALETTE.plaster, ...PALETTE.roofTones];
    expect(scanColors("palette", all)).toEqual([]);
  });
});

describe("look-dev is the single source", () => {
  it("palette.ts re-exports it", () => {
    expect(PALETTE).toBe(LOOKDEV.palette);
  });
  it("the day look is the style-lock-v1 look plus the S1 shadow fill", () => {
    const d = lookAt(0);
    expect(d.hemiIntensity).toBe(1.55); // lifted from 1.5 in S1 (shadow fill), see D-066
    expect(d.sunIntensity).toBe(2.4);
    expect(d.sun.toLowerCase()).toBe("#ffe6b3");
    expect(d.windowGlow).toBe(0);
  });
});
