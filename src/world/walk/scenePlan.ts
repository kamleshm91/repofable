import type { LayoutModel } from "@/types";
import { BOARD, planNameBoards } from "../addresses";
import type { IslandPlan } from "../island";
import { planJunctions, poleFootprints, poleKeepOut } from "../junctionPlan";
import { inMarket, marketFootprints, marketKeepOut, planMarkets } from "../marketPlan";
import { monumentFootprints, monumentKeepOut, planMonuments } from "../monumentPlan";
import { buildCollision, type Footprint } from "../stream/collision";
import { circleKeepOut, planTurningCircles } from "../turningCircles";
import { fitBuildingsToStreets } from "./buildingFit";
import { onDoorPath } from "../doorPaths";
import { parkedBoxes, withParked } from "./vehicles/parkedBoxes";
import { buildingFootprints, decorFootprints } from "./footprints";
import { allProps, DISTRICT_SIGN_BLOCK, meadowsFor, paddockFootprints, planDistrictSigns, planPlotFences, planStreetside, planWindmill, plotFenceEvery, propKeepOut, STREETSIDE_BLOCK, walkDecor, yardFootprints, yardPropsFor } from "./propPlan";
import { planBananas } from "./bananaPlan";
import { PLAYER_SCALE } from "./state";
import { planVehiclePlan } from "./vehiclePlan";
import { planVendors, vendorFootprints, vendorKeepOut } from "./vendorPlan";

/**
 * Everything solid in the walk-mode town, and the traffic that keeps clear of it: one pure plan, so the scene the player bumps into is
 * the one the renderer draws, and tests and scripts can build exactly what the browser builds. `glb` is false for the box fallback.
 */
export function planWalkScene(layout: LayoutModel, decor: number, glb: boolean, island: IslandPlan) {
  // Already done where the layout is made; here too, so a test or script planning the scene sees the same buildings.
  fitBuildingsToStreets(layout);
  const junctions = planJunctions(layout);
  const mill = glb && decor > 0 ? planWindmill(layout, island) : null;
  const extra: Footprint[] = decorFootprints(walkDecor(layout, decor));
  // The market: stalls, benches, planters and crates are solid; shoppers waiting at a counter too.
  for (const plan of planMarkets(layout)) extra.push(...marketFootprints(plan));
  const vendors = glb ? planVendors(layout, decor) : [];
  extra.push(...vendorFootprints(vendors));
  // Crossroads monuments are solid; so are the traffic-light poles, added after the routes are cut (they stand off the carriageway).
  const monuments = glb ? planMonuments(layout, decor) : [];
  extra.push(...monumentFootprints(monuments));
  // The windmill's base is one unit wide in the model; scaled it blocks like a small building.
  if (mill) extra.push({ x: mill.x, z: mill.z, hw: mill.scale, hd: mill.scale, rotationY: 0, kind: "building" });
  if (glb && decor > 0) for (const sp of planDistrictSigns(layout, PLAYER_SCALE)) extra.push({ x: sp.x, z: sp.z, hw: DISTRICT_SIGN_BLOCK.hw * sp.scale, hd: DISTRICT_SIGN_BLOCK.hd * sp.scale, rotationY: sp.rotationY, kind: "tree" });
  if (glb && decor > 0) {
    for (const it of planStreetside(layout, PLAYER_SCALE, Math.round(decor / 8))) {
      const b = STREETSIDE_BLOCK[it.asset];
      if (b) extra.push({ x: it.x, z: it.z, hw: b.hw * it.scale, hd: b.hd * it.scale, rotationY: it.rotationY, kind: "tree" });
    }
  }
  if (glb && decor > 0) extra.push(...planPlotFences(layout, PLAYER_SCALE, plotFenceEvery(decor)).footprints);
  // Paddock rails are solid (D-117): in through the gate or not at all.
  if (glb && decor > 0) extra.push(...paddockFootprints(meadowsFor(layout, decor), PLAYER_SCALE));
  if (glb && decor > 0) extra.push(...yardFootprints(yardPropsFor(layout, decor)));
  // The beach's banana plants (D-118): their stems are solid, the leaves overhead are walk-under, like a tree's canopy.
  const bananas = glb && decor > 0 ? planBananas(layout, decor) : [];
  extra.push(...yardFootprints(bananas));
  const houses = buildingFootprints(layout.lots, layout.landmarks.find((l) => l.kind === "town_hall")?.refId);
  const props = propKeepOut(glb && decor > 0 ? [...allProps(layout, decor), ...bananas] : [], [...(mill ? [{ x: mill.x, z: mill.z, r: mill.scale * 2 }] : []), ...marketKeepOut(layout), ...vendorKeepOut(vendors), ...monumentKeepOut(monuments), ...poleKeepOut(junctions)]);
  // Turning circles (D-095): the scenery above already gave way to them; their planters are solid.
  const circles = planTurningCircles(layout);
  for (const c of circles) extra.push({ x: c.x, z: c.z, hw: c.planter * 0.9, hd: c.planter * 0.9, rotationY: 0, kind: "well" });
  // Traffic routes keep clear of everything solid; the parked set dressing then becomes solid itself (and keeps off the circles).
  const inCircle = circleKeepOut(circles);
  // Garden walks (D-103) meet the footpath open: no parked cart, lay-by or name post stands across one.
  const onWalk = onDoorPath(layout);
  // The market keeps its whole field (D-108): no parked vehicle on its verge.
  const vplan = planVehiclePlan(layout, buildCollision(layout, extra, houses), (x, z, r) => props(x, z, r) || inMarket(layout, x, z, r + 0.5) || inCircle(x, z, r) || onWalk(x, z, r), circles);
  // Street name posts (D-097) stand at the corners, clear of everything above; like the light poles they are solid but off every route.
  // (And off the lay-bys and car parks.)
  const onPad = (x: number, z: number, r: number) =>
    vplan.pads.some((p) => {
      const dx = x - p.x;
      const dz = z - p.z;
      const tx = Math.sin(p.angle);
      const tz = Math.cos(p.angle);
      return Math.abs(dx * tx + dz * tz) < p.length / 2 + r + 0.3 && Math.abs(dx * p.nx + dz * p.nz) < p.depth / 2 + r + 0.3;
    });
  const boards = planNameBoards(layout, PLAYER_SCALE, (x, z, r) => props(x, z, r) || inCircle(x, z, r) || onPad(x, z, r) || onWalk(x, z, r));
  const posts: Footprint[] = boards.map((b) => ({ x: b.x, z: b.z, hw: BOARD.radius * 1.3 * PLAYER_SCALE, hd: BOARD.radius * 1.3 * PLAYER_SCALE, rotationY: 0, kind: "tree" }));
  // Parked vehicles are live (D-105): their boxes come and go as bays fill and empty, so they are kept apart from the fixed world.
  parkedBoxes.reset(vplan.parked);
  const collision = withParked(buildCollision(layout, [...extra, ...poleFootprints(junctions), ...posts], houses));
  return { collision, vplan, vendors, monuments, circles, boards };
}
