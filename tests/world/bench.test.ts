import { describe, expect, it } from "vitest";
import { benchSeats, nearestSeat, seatFor } from "@/world/walk/bench";

describe("bench seats", () => {
  it("puts the stand-up point in front of the seat, outside the bench", () => {
    const s = seatFor({ x: 10, z: 5, rotationY: Math.PI / 2, scale: 2.4 });
    expect(s.standX).toBeCloseTo(10 + 2.4, 5);
    expect(s.standZ).toBeCloseTo(5, 5);
  });
  it("keeps only benches and finds the nearest within reach", () => {
    const seats = benchSeats([
      { asset: "lamp", x: 0, z: 0, rotationY: 0, scale: 1 },
      { asset: "bench", x: 4, z: 0, rotationY: 0, scale: 2 },
      { asset: "bench", x: 9, z: 0, rotationY: 0, scale: 2 },
    ]);
    expect(seats).toHaveLength(2);
    expect(nearestSeat(seats, 5, 0, 3)?.x).toBe(4);
    expect(nearestSeat(seats, 50, 0, 3)).toBeNull();
  });
});
