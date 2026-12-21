import { describe, expect, it } from "vitest";
import { buildCollision, cameraClearance } from "@/world/stream/collision";
import { deadzone, gamepadIntent, mergeIntents, steerToTarget } from "@/world/walk/input";
import { inputToWorld } from "@/world/walk/state";
import type { LayoutModel } from "@/types";

describe("walk input", () => {
  it("ignores stick drift and still reaches full tilt", () => {
    expect(deadzone(0.1, 0.05)).toEqual([0, 0]);
    const [x] = deadzone(1, 0);
    expect(x).toBeCloseTo(1);
  });

  it("maps a gamepad: up on the stick is forward, A jumps, a trigger runs", () => {
    const i = gamepadIntent({ axes: [0, -1, 0, 0], buttons: Array.from({ length: 12 }, (_, k) => ({ pressed: k === 0 || k === 7 })) });
    expect(i.iz).toBeCloseTo(1);
    expect(i.jump).toBe(true);
    expect(i.run).toBe(true);
    expect(gamepadIntent(null).iz).toBe(0);
  });

  it("merging never exceeds the unit circle", () => {
    const m = mergeIntents({ ix: 1, iz: 0, run: false, jump: false }, { ix: 0, iz: 1, run: true, jump: false });
    expect(Math.hypot(m.ix, m.iz)).toBeCloseTo(1);
    expect(m.run).toBe(true);
  });

  it("steering toward a click walks in the right world direction for any camera heading", () => {
    for (const yaw of [0, 1, 2.5, -1.3]) {
      const { intent, arrived } = steerToTarget(0, 0, 10, -4, yaw);
      expect(arrived).toBe(false);
      const [wx, wz] = inputToWorld(yaw, intent.ix, intent.iz);
      expect(wx).toBeCloseTo(10 / Math.hypot(10, 4), 5);
      expect(wz).toBeCloseTo(-4 / Math.hypot(10, 4), 5);
    }
    expect(steerToTarget(0, 0, 0.3, 0.2, 0).arrived).toBe(true);
  });
});

describe("camera collision", () => {
  const layout = {
    lots: [{ fileId: "a", folderId: "f", x: 0, z: 10, width: 6, length: 6, height: 5, rotationY: 0, style: {} }],
    decor: [],
    landmarks: [],
  } as unknown as LayoutModel;

  it("pulls the camera in when a wall is behind the player", () => {
    const world = buildCollision(layout);
    const clear = cameraClearance(world, 0, 0, 0, 1, 20); // camera wants to be 20 units toward +z, wall starts at z = 7
    expect(clear).toBeLessThan(7);
    expect(clear).toBeGreaterThanOrEqual(2);
  });

  it("leaves the camera alone in the open", () => {
    const world = buildCollision(layout);
    expect(cameraClearance(world, 0, 0, 0, -1, 20)).toBe(20);
  });
});

describe("animation choice", () => {
  const base = { jumpT: 0, emote: null, speed: 0, running: false } as const;
  it("picks the clip from the walk state, jump first", async () => {
    const { chooseClip } = await import("@/world/walk/animController");
    expect(chooseClip(base).clip).toBe("idle");
    const { WALK_CYCLE_SPEED, RUN_CYCLE_SPEED } = await import("@/world/walk/animController");
    expect(chooseClip({ ...base, speed: WALK_CYCLE_SPEED })).toEqual({ clip: "walk", timeScale: 1 });
    expect(chooseClip({ ...base, speed: RUN_CYCLE_SPEED * 2, running: true })).toEqual({ clip: "run", timeScale: 2 });
    expect(chooseClip({ ...base, emote: "sit" }).clip).toBe("sit");
    expect(chooseClip({ ...base, emote: "wave", speed: 5, jumpT: 0.2 }).clip).toBe("jump");
  });
});
