import { describe, expect, it } from "vitest";
import { fireflyStrength } from "@/world/walk/Fireflies";
import { nightAt } from "@/world/daynight";

describe("fireflies", () => {
  it("are off for every hour between 6:30 and 17:30", () => {
    for (let h = 6.5; h <= 17.5; h += 0.25) expect(fireflyStrength(nightAt(h))).toBe(0);
  });
  it("are fully on at midnight", () => {
    expect(fireflyStrength(nightAt(0))).toBeGreaterThan(0.9);
  });
});
