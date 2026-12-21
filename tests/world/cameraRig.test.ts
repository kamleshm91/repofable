import { describe, expect, it } from "vitest";
import { PITCH_MAX, PITCH_MIN, clampPitch, clampZoom, rigHeights } from "@/world/walk/cameraRig";

describe("camera rig", () => {
  it("clamps pitch and zoom", () => {
    expect(clampPitch(-5)).toBe(PITCH_MIN);
    expect(clampPitch(5)).toBe(PITCH_MAX);
    expect(clampZoom(0)).toBeGreaterThan(0);
  });
  it("raises the camera as pitch grows and never lets it under the floor", () => {
    const lo = rigHeights(0.1, 10, 3, 1, 2.4).camY;
    const hi = rigHeights(1, 10, 3, 1, 2.4).camY;
    expect(hi).toBeGreaterThan(lo);
    expect(rigHeights(PITCH_MIN, 30, 3, 1.5, 2.4).camY).toBeGreaterThanOrEqual(1.5);
  });
  it("tips the look-at point up only when looking skyward", () => {
    expect(rigHeights(0.4, 10, 3, 1, 2.4).lookY).toBe(3);
    expect(rigHeights(PITCH_MIN, 10, 3, 1, 2.4).lookY).toBeGreaterThan(3 + 5);
  });
});
