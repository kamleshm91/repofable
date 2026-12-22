import { describe, expect, it } from "vitest";
import { KIND_LIST } from "@/lib/vehicles";
import { WHEEL_MARKS } from "@/world/walk/vehicles/models";

describe("wheel marks", () => {
  it("give each kind its own footprint", () => {
    const sig = (k: (typeof KIND_LIST)[number]) => JSON.stringify(WHEEL_MARKS[k]);
    expect(new Set(KIND_LIST.map(sig)).size).toBe(KIND_LIST.length);
  });
  it("count the wheels: bicycle line, trike three, cart two, coach four", () => {
    expect(new Set(WHEEL_MARKS.bicycle.map((w) => w.x)).size).toBe(1);
    expect(WHEEL_MARKS["market-trike"]).toHaveLength(3);
    expect(WHEEL_MARKS["donkey-cart"]).toHaveLength(2);
    expect(WHEEL_MARKS.stagecoach).toHaveLength(4);
  });
  it("have a wider gauge for the wagon than the donkey cart and the handcart", () => {
    const gauge = (k: (typeof KIND_LIST)[number]) => Math.max(...WHEEL_MARKS[k].map((w) => w.x)) * 2;
    expect(gauge("horse-wagon")).toBeGreaterThan(gauge("donkey-cart"));
    expect(gauge("donkey-cart")).toBeGreaterThan(gauge("handcart"));
  });
});
