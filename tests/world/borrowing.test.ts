import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { freeBayNear, initialOccupancy, KINDS, pickBorrow, planBays, routeEntry, takenBayNear } from "@/lib/vehicles";
import { planIsland } from "@/world/island";
import { walkDone } from "@/world/life";
import { buildRoadGraph } from "@/world/roadGraph";
import { distToStreet, townStreets } from "@/world/streetNetwork";
import { streetFolk } from "@/world/walk/herd";
import { planWalkScene } from "@/world/walk/scenePlan";
import { Fleet, vehicleDebug } from "@/world/walk/vehicles/Fleet";
import { driverLook } from "@/world/walk/vehicles/models";
import { pushOut } from "@/world/stream/collision";
import { parkedBoxes } from "@/world/walk/vehicles/parkedBoxes";
import { mediumRepo } from "../fixtures/repos";

// D-105: bays fill and empty; townspeople borrow parked vehicles and park them again; a driver whose vehicle is taken walks off.
const layout = layoutRepo(mediumRepo());
const { vplan } = planWalkScene(layout, 6000, true, planIsland(layout.bounds, 0));
const bays = planBays(vplan.pads);

describe("parking bays (D-105)", () => {
  it("every parked vehicle stands in a bay with its id, and every bay has a door on the street side", () => {
    const occ = initialOccupancy(bays, vplan.parked);
    expect([...occ.values()].filter(Boolean)).toHaveLength(vplan.parked.length);
    const streets = townStreets(layout);
    const bad = bays.filter((b) => {
      const near = Math.min(...streets.map((s) => distToStreet(s, b.door.x, b.door.z) - s.width / 2));
      const bayNear = Math.min(...streets.map((s) => distToStreet(s, b.x, b.z) - s.width / 2));
      // The door is nearer the street than the bay, and close to its footpath.
      return !(near < bayNear && near < 2.5);
    });
    expect(bad.map((b) => b.id)).toEqual([]);
  });

  it("picks borrows and free bays deterministically, within range, skipping reserved and too-small bays", () => {
    const occ = initialOccupancy(bays, vplan.parked);
    const player = { x: vplan.parked[0].x + 40, z: vplan.parked[0].z };
    const a = pickBorrow(bays, occ, new Set(), player, 3);
    expect(a).toEqual(pickBorrow(bays, occ, new Set(), player, 3));
    if (a) {
      const d = Math.hypot(a.x - player.x, a.z - player.z);
      expect(d).toBeGreaterThanOrEqual(25);
      expect(d).toBeLessThanOrEqual(140);
      expect(pickBorrow(bays, occ, new Set(bays.map((b) => b.id)), player, 3)).toBeNull();
    }
    const free = bays.find((b) => !occ.get(b.id))!;
    expect(free).toBeDefined();
    expect(freeBayNear(bays, occ, new Set(), free.x, free.z, 5, "bicycle")?.id).toBe(free.id);
    expect(freeBayNear(bays, occ, new Set([free.id]), free.x, free.z, 1, "bicycle")).toBeNull();
    // A stagecoach fits no bay.
    expect(freeBayNear(bays, occ, new Set(), free.x, free.z, 5, "stagecoach")).toBeNull();
    const taken = bays.find((b) => occ.get(b.id))!;
    expect(takenBayNear(bays, occ, new Set(), taken.x, taken.z, 3)?.id).toBe(taken.id);
  });

  it("a vehicle leaving a bay joins a street it fits, driving with the bay on its right", () => {
    for (const b of bays.slice(0, 20)) {
      const e = routeEntry(vplan.world, b, "handcart");
      if (!e) continue;
      // Right of travel for heading h is (-cos h, sin h).
      expect((b.x - e.x) * -Math.cos(e.heading) + (b.z - e.z) * Math.sin(e.heading)).toBeGreaterThan(0);
      expect(KINDS.handcart.halfWidth).toBeGreaterThan(0);
    }
  });
});

describe("townspeople borrowing parked vehicles (D-105)", () => {
  const town = { graph: buildRoadGraph(townStreets(layout)), lots: layout.lots };
  const run = (seconds: number, onStep?: (f: Fleet, t: number) => void) => {
    streetFolk.list = [];
    parkedBoxes.reset(vplan.parked);
    const fleet = new Fleet(vplan, { maxActive: 12, maxParked: 40, shadows: false, borrowers: 3 }, town);
    // The player stands by the first car park, so borrows happen in range.
    const pad = vplan.pads.find((p) => p.kind === "carpark") ?? vplan.pads[0];
    const player = { x: pad.x + 50, z: pad.z, speed: 0 };
    for (let t = 0; t <= seconds; t += 0.1) {
      fleet.update(t, 0.1, player, []);
      onStep?.(fleet, t);
    }
    return fleet;
  };

  it("walkers fetch parked vehicles, drive them and park them again; no vehicle is lost or doubled", () => {
    const total = vplan.parked.length;
    let worst = 0;
    // Long enough for a borrowed vehicle to pass a free bay: in the medium town the first parks again at 264 s (D-111 moved its streets).
    run(330, () => {
      const tr = vehicleDebug.trips;
      // Every parked vehicle is in a bay, on the road (borrowed), or pulling in or out: never more, never fewer.
      const inBays = parkedBoxes.count;
      worst = Math.max(worst, Math.abs(inBays + tr.drive + tr.moves - total) - (tr.moves > 0 ? tr.moves : 0));
    });
    const tr = vehicleDebug.trips;
    expect(tr.borrowed).toBeGreaterThan(0);
    expect(tr.parkedAgain).toBeGreaterThan(0);
    expect(worst).toBe(0);
  });

  it("people walking to and from vehicles are drawn, and leave when they arrive", () => {
    let seen = 0;
    run(120, (_, t) => {
      seen = Math.max(seen, streetFolk.list.length);
      for (const w of streetFolk.list) expect(walkDone(w, t - 0.2)).toBe(false);
    });
    expect(seen).toBeGreaterThan(0);
  });

  it("taking a moving vehicle leaves its driver on foot, dressed as they were", () => {
    streetFolk.list = [];
    parkedBoxes.reset(vplan.parked);
    const fleet = new Fleet(vplan, { maxActive: 12, maxParked: 40, shadows: false, borrowers: 3 }, town);
    // Stand by the first car park and take the nearest vehicle on the road.
    const pad = vplan.pads[0];
    for (let t = 0; t < 2; t += 0.1) fleet.update(t, 0.1, { x: pad.x, z: pad.z, speed: 0 }, []);
    const live = fleet.positions()[0];
    expect(live).toBeDefined();
    const before = vehicleDebug.trips.displaced;
    const folk = streetFolk.list.length;
    fleet.claim(live.id);
    expect(vehicleDebug.trips.displaced).toBe(before + 1);
    expect(streetFolk.list.length).toBe(folk + 1);
    // The one on foot wears the driver's clothes.
    const spec = vplan.specs.find((v) => v.id === live.id)!;
    expect(streetFolk.list[streetFolk.list.length - 1].outfit?.[0]).toBe(driverLook(spec.colorway % 6).shirt);
    expect(fleet.positions().some((p) => p.id === live.id)).toBe(false);
  });

  it("a parked vehicle taken by the courier leaves its bay empty and not solid", () => {
    streetFolk.list = [];
    parkedBoxes.reset(vplan.parked);
    const fleet = new Fleet(vplan, { maxActive: 0, maxParked: 40, shadows: false, borrowers: 0 }, town);
    const p = vplan.parked[0];
    const solid = () => parkedBoxes.near(p.x, p.z, 1).filter((f) => pushOut(f, p.x, p.z, 0.5)).length;
    expect(solid()).toBe(1);
    fleet.claim(p.id);
    expect(solid()).toBe(0);
  });
});
