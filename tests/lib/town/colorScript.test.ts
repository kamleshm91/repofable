import { describe, expect, it } from "vitest";
import { GOLDEN_HOUR, lookAtHour, shadowFill, sunDirection } from "@/lib/town/colorScript";

describe("colour script", () => {
  it("never lets shadows go black: the fill is at least a fifth of the light on a shaded face, at every hour", () => {
    for (let h = 0; h < 24; h += 0.25) expect(shadowFill(lookAtHour(h)), `hour ${h}`).toBeGreaterThan(0.2);
  });
  it("golden hour: warm orange key, low sun, teal shadow tint, lamps barely on", () => {
    const l = lookAtHour(GOLDEN_HOUR);
    const [r, , b] = [1, 3, 5].map((i) => parseInt(l.sunColor.slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(b + 60);
    expect(l.sunDir[1]).toBeLessThan(0.45);
    expect(l.sunDir[1]).toBeGreaterThan(0.1);
    const sh = [1, 3, 5].map((i) => parseInt(l.grade.shadow.slice(i, i + 2), 16));
    expect(sh[2]).toBeGreaterThan(sh[0]); // blue-green, not warm
    expect(l.lamps).toBeLessThan(0.3);
  });
  it("blue hour has lantern glow, night has moonlight blue key and warm lamps", () => {
    expect(lookAtHour(20.2).lamps).toBeGreaterThan(0.9);
    const n = lookAtHour(23);
    expect(parseInt(n.sunColor.slice(5, 7), 16)).toBeGreaterThan(parseInt(n.sunColor.slice(1, 3), 16));
    expect(n.lamps).toBe(1);
    expect(n.windows).toBeGreaterThan(0.5);
  });
  it("is continuous across midnight and returns unit sun vectors", () => {
    expect(lookAtHour(24).skyTop).toBe(lookAtHour(0).skyTop);
    for (let h = 0; h < 24; h += 1) expect(Math.hypot(...sunDirection(h))).toBeCloseTo(1, 5);
  });
  it("the sun rises in the east and sets in the west", () => {
    expect(sunDirection(7)[0]).toBeGreaterThan(0);
    expect(sunDirection(19)[0]).toBeLessThan(0);
  });
});
