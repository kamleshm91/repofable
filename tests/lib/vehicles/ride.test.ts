import { describe, expect, it } from "vitest";
import { autoDismount, maxSteer, stepRide, TRIKE, type RideState } from "@/lib/vehicles";
import { DEFAULT_RINGS, frameBudgetForSpeed, ringsForSpeed } from "@/world/stream/rings";

const start: RideState = { x: 0, z: 0, heading: 0, v: 0, steer: 0 };
const run = (s: RideState, input: Parameters<typeof stepRide>[1], seconds: number) => {
  let cur = s;
  for (let i = 0; i < seconds * 60; i++) cur = stepRide(cur, input, 1 / 60);
  return cur;
};

describe("tricycle physics", () => {
  it("accelerates to 6 m/s and no further without the boost, 9 m/s with it", () => {
    expect(run(start, { throttle: 1, turn: 0, boost: false }, 5).v).toBeCloseTo(TRIKE.cruise, 1);
    expect(run(start, { throttle: 1, turn: 0, boost: true }, 6).v).toBeCloseTo(TRIKE.boost, 1);
    expect(TRIKE.cruise / 2.4).toBe(6);
    expect(TRIKE.boost / 2.4).toBe(9);
  });
  it("goes straight along its heading", () => {
    const s = run({ ...start, heading: Math.PI / 2 }, { throttle: 1, turn: 0, boost: false }, 2);
    expect(s.x).toBeGreaterThan(10);
    expect(Math.abs(s.z)).toBeLessThan(0.01);
  });
  it("turns on an arc whose radius grows with speed", () => {
    const radius = (v: number) => {
      // Hold a constant speed and full right stick, measure the circle from a quarter turn.
      let s: RideState = { ...start, v };
      let prev = s;
      let turned = 0;
      let dist = 0;
      for (let i = 0; i < 600 && turned < Math.PI / 2; i++) {
        prev = s;
        s = stepRide(s, { throttle: v > 5 ? 1 : 0.0001, turn: 1, boost: false }, 1 / 60);
        s.v = v;
        turned += s.heading - prev.heading;
        dist += Math.hypot(s.x - prev.x, s.z - prev.z);
      }
      return dist / turned;
    };
    expect(radius(14)).toBeGreaterThan(radius(4));
    expect(radius(4)).toBeGreaterThan(2);
  });
  it("steering is shallower at speed", () => {
    expect(maxSteer(14)).toBeLessThan(maxSteer(2));
  });
  it("brakes, then reverses slowly", () => {
    const s = run({ ...start, v: 10 }, { throttle: -1, turn: 0, boost: false }, 3);
    expect(s.v).toBeLessThan(0);
    expect(s.v).toBeGreaterThanOrEqual(-TRIKE.reverse - 1e-6);
  });
  it("coasts to a stop", () => {
    expect(run({ ...start, v: 10 }, { throttle: 0, turn: 0, boost: false }, 6).v).toBeLessThan(0.5);
  });
});

describe("auto-dismount", () => {
  it("water beats stairs beats door", () => {
    expect(autoDismount({ nearDoor: true, waterAhead: true, stairsAhead: true })).toBe("water");
    expect(autoDismount({ nearDoor: true, waterAhead: false, stairsAhead: true })).toBe("stairs");
    expect(autoDismount({ nearDoor: true, waterAhead: false, stairsAhead: false })).toBe("door");
    expect(autoDismount({ nearDoor: false, waterAhead: false, stairsAhead: false })).toBeNull();
  });
});

describe("streaming at speed", () => {
  it("leaves walking-pace rings unchanged", () => {
    expect(ringsForSpeed(DEFAULT_RINGS, 4.5)).toEqual(DEFAULT_RINGS);
  });
  it("grows rings, look-ahead and frame budget with speed", () => {
    const fast = ringsForSpeed(DEFAULT_RINGS, 21.6);
    expect(fast.far).toBeGreaterThan(DEFAULT_RINGS.far);
    expect(fast.lookAhead).toBeGreaterThan(DEFAULT_RINGS.lookAhead * 1.8);
    expect(frameBudgetForSpeed(21.6)).toBeGreaterThan(frameBudgetForSpeed(4.5));
    expect(frameBudgetForSpeed(4.5)).toBe(2);
  });
  it("at full speed the look-ahead point is always inside the far ring", () => {
    const fast = ringsForSpeed(DEFAULT_RINGS, 21.6);
    expect(21.6 * fast.lookAhead).toBeLessThan(fast.far);
  });
});

describe("every vehicle kind is rideable (D-070)", () => {
  it("has handling for each kind, and lighter vehicles are quicker than carts", async () => {
    const { KIND_LIST, RIDE_SPECS, stepRide } = await import("@/lib/vehicles");
    for (const k of KIND_LIST) {
      const spec = RIDE_SPECS[k];
      expect(spec.cruise).toBeGreaterThan(0);
      let s = { x: 0, z: 0, heading: 0, v: 0, steer: 0 };
      for (let i = 0; i < 400; i++) s = stepRide(s, { throttle: 1, turn: 0, boost: false }, 1 / 60, spec);
      expect(s.v).toBeCloseTo(spec.cruise, 0);
      expect(s.z).toBeGreaterThan(10);
    }
    expect(RIDE_SPECS.bicycle.cruise).toBeGreaterThan(RIDE_SPECS.handcart.cruise);
    expect(RIDE_SPECS["horse-wagon"].wheelbase).toBeGreaterThan(RIDE_SPECS.bicycle.wheelbase);
  });
});
