import { describe, expect, it } from "vitest";
import { EYE_HEIGHT, FOCUS_HEIGHT, PITCH_DEFAULT, PITCH_MAX, PITCH_MIN, TPV_DIST, ZOOM_MAX, ZOOM_MIN, clampPitch, clampZoom, eyeRig, nextView, rigHeights, wheelView } from "@/world/walk/cameraRig";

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

  it("sits close behind the courier like an action game: about two and a half heights back, under two heights up", () => {
    const height = 1.3; // the courier model, in courier scales
    expect(TPV_DIST / height).toBeGreaterThan(2);
    expect(TPV_DIST / height).toBeLessThan(3.2);
    const { camY } = rigHeights(PITCH_DEFAULT, TPV_DIST + 1.1, FOCUS_HEIGHT, 0.5, 1);
    expect(camY / height).toBeLessThan(2);
    expect(camY).toBeGreaterThan(FOCUS_HEIGHT);
  });
  it("V cycles third person, first person, aerial, and skips aerial indoors", () => {
    expect(nextView("third", false, false)).toEqual({ view: "first", aerial: false });
    expect(nextView("first", false, false)).toEqual({ view: "third", aerial: true });
    expect(nextView("third", true, false)).toEqual({ view: "third", aerial: false });
    expect(nextView("first", false, true)).toEqual({ view: "third", aerial: false });
  });
  it("the wheel zooms third person and slides into and out of first person", () => {
    expect(wheelView("third", 1, 100).zoom).toBeGreaterThan(1);
    expect(wheelView("third", 1, -100)).toEqual({ view: "third", zoom: expect.closeTo(Math.exp(-0.1), 6) });
    expect(wheelView("third", ZOOM_MIN, -100).view).toBe("first");
    expect(wheelView("first", ZOOM_MIN, -100).view).toBe("first");
    expect(wheelView("first", ZOOM_MIN, 100)).toEqual({ view: "third", zoom: ZOOM_MIN });
    expect(wheelView("third", ZOOM_MAX, 500).zoom).toBe(ZOOM_MAX);
  });
  it("first person looks from the eyes, along the heading, up and down with the look angle", () => {
    const level = eyeRig(0, 0, 0, 0, 0, 2.4);
    expect(level.eye[1]).toBeCloseTo(EYE_HEIGHT * 2.4);
    // Yaw 0 looks toward -z, and the eye sits a little ahead of the face.
    expect(level.eye[2]).toBeLessThan(0);
    expect(level.target[2]).toBeLessThan(level.eye[2]);
    expect(level.target[1]).toBeCloseTo(level.eye[1]);
    expect(eyeRig(0, 0, 0, 0, 0.5, 2.4).target[1]).toBeGreaterThan(level.eye[1]);
    expect(eyeRig(0, 0, 0, Math.PI / 2, 0, 2.4).target[0]).toBeLessThan(-5);
  });
});
