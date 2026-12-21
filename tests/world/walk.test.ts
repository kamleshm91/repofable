import { describe, expect, it } from "vitest";
import { forward, inputToWorld, right, turnToward } from "@/world/walk/state";

describe("walk movement helpers", () => {
  it("yaw 0 looks toward -z, with +x on the right", () => {
    const [fx, fz] = forward(0);
    expect(fx).toBeCloseTo(0);
    expect(fz).toBeCloseTo(-1);
    expect(right(0)[0]).toBeCloseTo(1);
  });

  it("maps input relative to the camera", () => {
    const [x, z] = inputToWorld(Math.PI / 2, 0, 1); // looking toward -x
    expect(x).toBeCloseTo(-1);
    expect(z).toBeCloseTo(0);
    const [rx, rz] = inputToWorld(0, 1, 0);
    expect(rx).toBeCloseTo(1);
    expect(rz).toBeCloseTo(0);
  });

  it("turns the short way round and never overshoots", () => {
    expect(turnToward(0, 0.2, 1)).toBeCloseTo(0.2);
    expect(turnToward(0, 3, 0.5)).toBeCloseTo(0.5);
    expect(turnToward(3, -3, 1)).toBeGreaterThan(3); // crosses pi rather than swinging back through 0
  });
});
