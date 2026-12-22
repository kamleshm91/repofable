import { describe, expect, it } from "vitest";
import { joinStreets } from "@/lib/vehicles/join";
import { laneOffsetFor } from "@/lib/vehicles/sim";

const street = (id: string, pts: Array<[number, number]>, width: number) => ({ id, kind: "street", width, points: pts.map(([x, z]) => ({ x, z })) });

describe("joinStreets", () => {
  it("carries a street that stops short on to the centre line of the one it points at", () => {
    const main = street("m", [[-100, 0], [100, 0]], 14);
    const side = street("s", [[0, 60], [0, 14]], 8);
    const [, s] = joinStreets([main, side]);
    expect(s.points[s.points.length - 1]).toEqual({ x: 0, z: 0 });
  });
  it("leaves a street alone when it points away or is already touching", () => {
    const main = street("m", [[-100, 0], [100, 0]], 14);
    const away = street("a", [[20, 14], [80, 14]], 8);
    const touching = street("t", [[40, 60], [40, 6]], 8);
    const out = joinStreets([main, away, touching]);
    expect(out[1].points).toEqual(away.points);
    expect(out[2].points).toEqual(touching.points);
  });
  it("keeps right on a single-lane street so a returning vehicle uses the other side", () => {
    expect(laneOffsetFor("handcart", 8)).toBeGreaterThan(0.3);
  });
});
