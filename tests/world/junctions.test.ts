import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { footpathOffset, roadProfile } from "@/lib/vehicles/profile";
import { activate, attachSignals, buildWorld, step } from "@/lib/vehicles/sim";
import type { Live } from "@/lib/vehicles/types";
import { densify } from "@/lib/vehicles/routes";
import { signalLight, SIGNAL_CYCLE, SIGNAL_GREEN } from "@/lib/vehicles/signals";
import type { Route, VehicleSpec } from "@/lib/vehicles/types";
import { junctionMarks, planJunctions, polePosition, signalPoles, ZEBRA_DEPTH, ZEBRA_REACH } from "@/world/junctionPlan";
import { MONUMENT_R, monumentCap, planMonuments } from "@/world/monumentPlan";
import { townStreets } from "@/world/streetNetwork";
import { largeRepo, mediumRepo } from "../fixtures/repos";

const segDist = (x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) => {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - (a.x + ex * t), z - (a.z + ez * t));
};
const toStreet = (pts: ReadonlyArray<{ x: number; z: number }>, x: number, z: number) => Math.min(...pts.slice(1).map((p, i) => segDist(x, z, pts[i], p)));
const inLot = (l: { x: number; z: number; width: number; length: number; rotationY: number }, x: number, z: number, pad: number) => {
  const dx = x - l.x;
  const dz = z - l.z;
  const c = Math.cos(l.rotationY);
  const s = Math.sin(l.rotationY);
  return Math.abs(dx * c - dz * s) < l.width / 2 + pad && Math.abs(dx * s + dz * c) < l.length / 2 + pad;
};

describe("traffic-light timing", () => {
  it("the two groups take turns and are never green together, with amber between", () => {
    let green0 = 0;
    for (let t = 0; t < SIGNAL_CYCLE * 3; t += 0.05) {
      const a = signalLight(0, t);
      const b = signalLight(1, t);
      expect(a === "green" && b === "green").toBe(false);
      expect(a !== "red" && b !== "red").toBe(false);
      if (a === "green") green0 += 0.05;
    }
    expect(green0 / 3).toBeCloseTo(SIGNAL_GREEN, 0);
    // Green turns amber before red.
    expect(signalLight(0, SIGNAL_GREEN + 0.1)).toBe("amber");
    expect(signalLight(0, -1)).toBe("red");
  });
});

describe("junctions, lights and zebra crossings", () => {
  for (const [name, make] of [["medium", mediumRepo], ["large", largeRepo]] as const) {
    const layout = layoutRepo(make());
    const junctions = planJunctions(layout);
    const lit = junctions.filter((j) => j.signal);
    const streets = townStreets(layout).filter((r) => r.kind === "street");
    const byId = new Map(streets.map((r) => [r.id, r] as const));

    it(`${name}: busy junctions get lights, with both signal groups, deterministic`, () => {
      expect(lit.length).toBeGreaterThan(5);
      expect(planJunctions(layoutRepo(make()))).toEqual(junctions);
      for (const j of lit) {
        expect(j.arms.length).toBeGreaterThanOrEqual(3);
        expect(new Set(j.arms.map((a) => a.group)).size).toBe(2);
        expect(j.arms.some((a) => a.width >= 10)).toBe(true);
      }
    });

    it(`${name}: zebra stripes and stop lines lie on their arm's carriageway`, () => {
      const marks = junctionMarks(junctions);
      expect(marks.length).toBeGreaterThan(lit.length * 3 * 3);
      for (const j of lit) for (const a of j.arms) {
        const r = byId.get(a.roadId)!;
        const zx = j.x + a.ux * a.zebra;
        const zz = j.z + a.uz * a.zebra;
        expect(toStreet(r.points, zx, zz)).toBeLessThan(0.6);
        // At the mouth: off the crossing street's carriageway, and spanning the line of its footpaths, so walkers along them cross on it.
        for (const b of j.arms) {
          if (b === a || b.roadId === a.roadId || Math.abs(a.ux * b.uz - a.uz * b.ux) < 0.7) continue;
          const sin = Math.abs(a.ux * b.uz - a.uz * b.ux);
          expect(toStreet(byId.get(b.roadId)!.points, zx, zz)).toBeGreaterThan(roadProfile(b.width).carriage / 2);
          const line = footpathOffset(b.width) / sin;
          // (A street narrower than the arm's widest crossing street meets it a little short of the stripes: within the walkers' reach of it.)
          expect(line).toBeGreaterThan(a.zebra - ZEBRA_DEPTH / 2 - ZEBRA_REACH);
          expect(line).toBeLessThan(a.zebra + ZEBRA_DEPTH / 2);
        }
      }
    });

    it(`${name}: light poles stand off every carriageway and out of every house`, () => {
      expect(lit.flatMap((j) => j.arms).filter((a) => a.pole !== 0).length).toBeGreaterThan(lit.length * 2);
      for (const j of lit) for (const a of j.arms) {
        if (a.pole === 0) continue;
        const p = polePosition(j, a);
        for (const r of streets) expect(toStreet(r.points, p.x, p.z)).toBeGreaterThan(roadProfile(r.width).carriage / 2 + 0.3);
        for (const l of layout.lots) expect(inLot(l, p.x, p.z, 0.2)).toBe(false);
      }
    }, 20_000); // about 2 s alone, but the suite runs files in parallel

    it(`${name}: a monument at the corner of crossroads, clear of streets, houses and poles, named after a folder`, () => {
      const ms = planMonuments(layout, 3000);
      expect(ms.length).toBeGreaterThan(2);
      expect(ms.length).toBeLessThanOrEqual(monumentCap(3000));
      expect(planMonuments(layout, 0)).toHaveLength(0);
      const poles = signalPoles(junctions);
      for (const m of ms) {
        expect(layout.districts.find((d) => d.folderId === m.folderId)?.label).toBe(m.label);
        for (const r of streets) expect(toStreet(r.points, m.x, m.z)).toBeGreaterThan(r.width / 2 + MONUMENT_R);
        for (const l of layout.lots) expect(inLot(l, m.x, m.z, MONUMENT_R)).toBe(false);
        for (const p of poles) expect(Math.hypot(p.x - m.x, p.z - m.z)).toBeGreaterThan(MONUMENT_R + 1);
        // It faces its crossroads, a few units away.
        const j = junctions.find((o) => `${o.id}#monument` === m.id)!;
        expect(j.kind).toBe("cross");
        expect(Math.hypot(j.x - m.x, j.z - m.z)).toBeLessThan(25);
        expect(Math.hypot(j.x - (m.x + Math.sin(m.rotationY)), j.z - (m.z + Math.cos(m.rotationY)))).toBeLessThan(Math.hypot(j.x - m.x, j.z - m.z));
      }
    });
  }
});

describe("vehicles obey the lights", () => {
  // A plain crossroads of two main streets through the origin.
  const route = (id: string, pts: Array<{ x: number; z: number }>): Route => {
    const { pts: points, cum } = densify(pts, 2);
    return { id: `${id}#0`, roadId: id, width: 14, points, cum, length: cum[cum.length - 1] };
  };
  const routes = [route("ew", [{ x: -120, z: 0 }, { x: 120, z: 0 }]), route("ns", [{ x: 0, z: -120 }, { x: 0, z: 120 }])];
  const stop = 12;
  const arms = [
    { roadId: "ew", ux: -1, uz: 0, stop, group: 0 as const },
    { roadId: "ew", ux: 1, uz: 0, stop, group: 0 as const },
    { roadId: "ns", ux: 0, uz: -1, stop, group: 1 as const },
    { roadId: "ns", ux: 0, uz: 1, stop, group: 1 as const },
  ];
  const world = attachSignals(buildWorld(routes), [{ x: 0, z: 0, offset: 0, arms }]);
  const spec: VehicleSpec = { id: "t", kind: "scooter", route: 0, s0: 40, dir: 1, speed: 8, colorway: 0, seed: 1 };

  it("puts a stop on each approach, for the traffic driving in", () => {
    expect(world.stops![0].map((s) => [Math.round(s.s), s.dir]).sort()).toEqual([[108, 1], [132, -1]].sort());
    expect(world.signalled!.some(Boolean)).toBe(true);
  });

  it("stops at the line on red and drives on when it turns green", () => {
    const l: Live = activate(spec, world, 0);
    l.s = 40;
    l.x = -80;
    // Group 0 is red from 11.5 s to 26 s: hold the clock at 12 s.
    for (let i = 0; i < 600; i++) step(l, 1 / 30, { world, others: [], walkers: [], t: 12 });
    const line = 120 - stop;
    expect(l.v).toBeLessThan(0.05);
    expect(l.s).toBeLessThan(line);
    expect(l.s).toBeGreaterThan(line - 6);
    expect(l.state).toBe("signal");
    // Green from 26 s (the next cycle): it drives into the junction and on (straight on, or turning into the cross street).
    const odo = l.odo;
    for (let i = 0; i < 270; i++) step(l, 1 / 30, { world, others: [], walkers: [], t: 26 + i / 30 });
    expect(l.odo - odo).toBeGreaterThan(30);
  });

  it("the cross street's traffic goes while this one waits", () => {
    const l: Live = activate({ ...spec, id: "n", route: 1 }, world, 0);
    l.s = 40;
    for (let i = 0; i < 700; i++) step(l, 1 / 30, { world, others: [], walkers: [], t: 14 });
    expect(l.odo).toBeGreaterThan(110);
    expect(l.state).not.toBe("signal");
  });
});
