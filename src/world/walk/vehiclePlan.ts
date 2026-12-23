import { hash32 } from "@/lib/layout/random";
import { boxOnStreet, streetIndex, townStreets } from "../streetNetwork";
import { attachCircles, attachSignals, buildWorld, KINDS, planParking, planRoutes, planVehicles, type CircleIn, type ParkedSpec, type ParkingPad, type Route, type VehicleSpec, type VehicleWorld } from "@/lib/vehicles";
import type { LayoutModel } from "@/types";
import { plazaRadius } from "../decor";
import { inSquareField } from "../plazaShape";
import { planJunctions } from "../junctionPlan";
import { pushOut, type CollisionWorld, type Footprint } from "../stream/collision";

export interface VehiclePlan {
  routes: Route[];
  world: VehicleWorld;
  specs: VehicleSpec[];
  parked: ParkedSpec[];
  /** Lay-bys and car parks (D-099): the paved bays the parked vehicles stand in. */
  pads: ParkingPad[];
  /** What the player bumps into: one box per parked vehicle. */
  parkedFootprints: Footprint[];
}

/** Everything deterministic about the traffic of one town: routes on clear stretches of street, the ambient fleet and the parked set dressing. */
export function planVehiclePlan(layout: LayoutModel, collision: CollisionWorld, keepOut: (x: number, z: number, r: number) => boolean = () => false, circles: readonly CircleIn[] = []): VehiclePlan {
  const blocked = (x: number, z: number, r: number) => collision.near(x, z, r).some((f) => pushOut(f, x, z, r) !== null);
  const streets = townStreets(layout).filter((r) => r.kind === "street").map((r) => ({ id: r.id, points: r.points, width: r.width }));
  const square = layout.landmarks.find((l) => l.kind === "square");
  const plaza = square ? { x: square.x, z: square.z, r: plazaRadius({ lots: layout.lots, landmarks: layout.landmarks }) } : null;
  // The market square is for people (D-086): no route runs through it; a street that crosses it is cut at its edge.
  const inPlaza = (x: number, z: number, r: number) => !!plaza && inSquareField({ lots: layout.lots, landmarks: layout.landmarks }, x, z, 1.5 + r);
  const routes = planRoutes(streets, (x, z, r) => blocked(x, z, r) || inPlaza(x, z, r));
  const seed = hash32(layout.repoId);
  // The lights the town draws are the lights its traffic obeys (D-089).
  // Dead ends with a turning circle are driven round it (D-095).
  const world = attachCircles(attachSignals(buildWorld(routes), planJunctions(layout).filter((j) => j.signal)), circles);
  const specs = planVehicles(routes, seed);
  // Parked set dressing never stands on a street or its footpath (D-090): near junctions a verge spot can fall on the cross street.
  const everyStreet = townStreets(layout).filter((r) => r.kind !== "bridge");
  const nearStreets = streetIndex(everyStreet);
  const widest = Math.max(0, ...everyStreet.map((r) => r.width));
  // Parked vehicles stand in lay-bys and car parks (D-099), never on a street or its footpath (D-090).
  const { pads, parked } = planParking({
    routes,
    lots: layout.lots.map((l) => ({ x: l.x, z: l.z, archetype: l.style.archetype })),
    plaza,
    blocked: (x, z, r) => blocked(x, z, r) || keepOut(x, z, r),
    onStreet: (box) => boxOnStreet(box, nearStreets(box.x, box.z, Math.hypot(box.hw, box.hd) + widest / 2 + 1), 0.2),
    seed,
  });
  const parkedFootprints: Footprint[] = parked.map((p) => ({ x: p.x, z: p.z, hw: KINDS[p.kind].halfWidth * 0.8, hd: KINDS[p.kind].length / 2 * 0.8, rotationY: p.rotationY, kind: "fence" }));
  return { routes, world, specs, parked, pads, parkedFootprints };
}
