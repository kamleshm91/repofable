"use client";

import { kerbPose, townStreets } from "../streetNetwork";
import { KINDS } from "@/lib/vehicles";
import { meadowsFor } from "./propPlan";
import { Canvas } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Color, Fog, NeutralToneMapping } from "three";
import { useWorldStore } from "@/store/world";
import type { LayoutModel, LotLayout, RepoModel } from "@/types";
import { Buildings } from "../Buildings";
import { planCamera, mainDistrict } from "../camera";
import { DecorLayer } from "../DecorLayer";
import { SKY_COLOR } from "../districtColors";
import { Districts, GroundPlane } from "../Ground";
import { isOnIsland, planIsland } from "../island";
import { LifeLayer } from "../LifeLayer";
import { QUALITY_SETTINGS } from "../quality";
import { Roads } from "../Roads";
import { DayNight, Lighting, QualityGovernor, RenderStats, SkyDome } from "../Rig";
import { hash32 } from "@/lib/layout/random";
import type { TownEntry } from "../townIndex";
import { Effects } from "../Town";
import { LOOKDEV } from "../lookdev";
import { buildCollision, pushOut } from "../stream/collision";
import { ChunkRenderer } from "./ChunkRenderer";
import { Dust } from "./Dust";
import { MarkerBeacon } from "./MarkerBeacon";
import { GlbBuildings } from "./GlbBuildings";
import { InteriorStage } from "./InteriorStage";
import { world as scene } from "./interactions";
import { useFocusTeleport } from "./teleport";
import { Fireflies } from "./Fireflies";
import { AirLife } from "./AirLife";
import { StringLights } from "./StringLights";
import { MarketLayer } from "./MarketLayer";
import { VendorLayer } from "./VendorLayer";
import { JunctionLayer } from "./JunctionLayer";
import { planJunctions, poleFootprints, poleKeepOut } from "../junctionPlan";
import { monumentFootprints, monumentKeepOut, planMonuments } from "../monumentPlan";
import { planVendors, vendorFootprints, vendorKeepOut } from "./vendorPlan";
import { marketFootprints, marketKeepOut, planMarket } from "../marketPlan";
import { HarborLayer, harborDebug } from "./HarborLayer";
import { planHarbor } from "./harborPlan";
import { parseWalkLink, writeWalkLink } from "./shareLink";
import { chimneyWorld } from "./buildingKit";
import { PropLayer } from "./PropLayer";
import { VehicleLayer } from "./vehicles/VehicleLayer";
import { CourierTrikeLayer } from "./vehicles/CourierTrikeLayer";
import { planVehiclePlan } from "./vehiclePlan";
import { WalkAnimals } from "./WalkAnimals";
import type { Mesh } from "three";
import { hour } from "../daynight";
import { Stars } from "./Stars";
import { SkyClouds } from "./SkyClouds";
import { SunSky } from "./SunSky";
import { allProps, marketProps, propKeepOut, walkDecor, yardFootprints, yardPropsFor, DISTRICT_SIGN_BLOCK, planDistrictSigns, planExtras, planPlotFences, planStreetside, planWindmill, plotFenceEvery, STREETSIDE_BLOCK } from "./propPlan";
import { buildingFootprints, decorFootprints } from "./footprints";
import { Hills } from "./Hills";
import { benchSeats } from "./bench";
import { clickTarget } from "./input";
import { Player } from "./Player";
import { Skyline } from "./Skyline";
import { HallClock } from "./HallClock";
import { kerb, ride } from "./ride";
import { PLAYER_SCALE, walkState, walkStats } from "./state";
import { Water } from "./Water";

interface Props {
  repo: RepoModel;
  layout: LayoutModel;
  entries: Map<string, TownEntry>;
  showStats: boolean;
  debug: boolean;
}

const FOG: [number, number] = [LOOKDEV.fog.near, LOOKDEV.fog.far];

/** Where the player starts: the square, or the origin. A shared link (?p=x,z&r=yaw) overrides it. */
function startPose(layout: LayoutModel) {
  const sq = layout.landmarks.find((l) => l.kind === "square");
  const link = parseWalkLink(new URLSearchParams(window.location.search));
  walkState.x = link.x ?? sq?.x ?? 0;
  walkState.z = link.z ?? (sq?.z ?? 0) + 6 * PLAYER_SCALE;
  walkState.yaw = link.yaw ?? 0;
  walkState.facing = walkState.yaw + Math.PI;
  walkState.vx = walkState.vz = 0;
}

export default function WalkTown({ repo, layout, entries, debug }: Props) {
  const plan = useMemo(() => planCamera(layout.bounds, mainDistrict(layout)), [layout]);
  const baseIsland = useMemo(() => planIsland(layout.bounds, plan.maxDistance), [layout, plan.maxDistance]);
  // The harbor's pier is walkable ground beyond the island's edge, so the island plan carries it.
  const harbor = useMemo(() => planHarbor(baseIsland, repo, layout.repoId, layout.landmarks.find((l) => l.kind === "square")?.x ?? 0, debug && new URLSearchParams(window.location.search).get("harborDemo") === "1"), [baseIsland, repo, layout, debug]);
  const island = useMemo(() => ({ ...baseIsland, extra: harbor.walkable }), [baseIsland, harbor]);
  const seed = useMemo(() => hash32(layout.repoId), [layout.repoId]);
  const [nearLots, setNearLots] = useState<LotLayout[]>([]);
  const [farLots, setFarLots] = useState<LotLayout[]>([]);
  // The sun disc, handed to the god-ray effect once it exists.
  const [sun, setSun] = useState<Mesh | null>(null);
  const onLots = useCallback((near: LotLayout[], far: LotLayout[]) => {
    setNearLots(near);
    setFarLots(far);
  }, []);
  // ?models=box keeps the old procedural kit and grey far boxes as a fallback (D-032).
  const glb = useWorldStore((s) => s.buildingModels) !== "box";
  const quality = useWorldStore((s) => s.quality);
  // The scenery that blocks the player is the same plan the renderer draws, so what you see is what you bump into.
  const junctions = useMemo(() => planJunctions(layout), [layout]);
  const { collision, vplan, vendors, monuments } = useMemo(() => {
    const decor = QUALITY_SETTINGS[quality].decor;
    const mill = glb && decor > 0 ? planWindmill(layout, island) : null;
    const extra = decorFootprints(walkDecor(layout, decor));
    // The market: stalls, benches, planters and crates are solid; shoppers waiting at a counter too.
    extra.push(...marketFootprints(planMarket(layout)));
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
    if (glb && decor > 0) extra.push(...yardFootprints(yardPropsFor(layout, decor)));
    // Traffic routes keep clear of everything solid; the parked set dressing then becomes solid itself.
    const houses = buildingFootprints(layout.lots, layout.landmarks.find((l) => l.kind === "town_hall")?.refId);
    const vplan = planVehiclePlan(layout, buildCollision(layout, extra, houses), propKeepOut(glb && decor > 0 ? allProps(layout, decor) : [], [...(mill ? [{ x: mill.x, z: mill.z, r: mill.scale * 2 }] : []), ...marketKeepOut(layout), ...vendorKeepOut(vendors), ...monumentKeepOut(monuments), ...poleKeepOut(junctions)]));
    return { collision: buildCollision(layout, [...extra, ...vplan.parkedFootprints, ...poleFootprints(junctions)], houses), vplan, vendors, monuments };
  }, [layout, quality, glb, island, junctions]);
  // A vehicle the courier hops off on a carriageway pulls over to the kerb, clear of houses and scenery.
  useEffect(() => {
    const streets = townStreets(layout);
    kerb.pullOver = (x, z, heading, kind) => kerbPose(streets, x, z, heading, KINDS[kind].halfWidth, KINDS[kind].length, (px, pz, r) => collision.near(px, pz, r).some((f) => pushOut(f, px, pz, r) !== null) || !isOnIsland(island, px, pz));
    return () => {
      kerb.pullOver = null;
    };
  }, [layout, collision, island]);
  const hallId = useMemo(() => layout.landmarks.find((l) => l.kind === "town_hall")?.refId, [layout]);
  const smokeSources = useMemo(() => (glb ? nearLots.flatMap((l) => chimneyWorld(l, l.fileId === hallId) ?? []) : undefined), [glb, nearLots, hallId]);
  useMemo(() => startPose(layout), [layout]);
  const inside = useWorldStore((s) => s.walk.inside);
  useEffect(() => {
    useWorldStore.getState().setWalk({ mode: true, prompt: null, entering: null, inside: null, aerial: false });
    // A shared night link opens at night; the store is written here, not during render.
    // The clock runs from the first frame, unless the link asked for night, which stays night until the visitor turns the cycle on.
    if (parseWalkLink(new URLSearchParams(window.location.search)).night) useWorldStore.getState().setNight(true);
    else useWorldStore.getState().setCycle(true);
    scene.stage = null;
    scene.stageWorld = null;
    return () => {
      useWorldStore.getState().setCycle(false);
      useWorldStore.getState().setWalk({ mode: false, prompt: null, entering: null, inside: null });
    };
  }, [layout]);
  useEffect(() => {
    for (const lot of layout.lots) scene.names.set(lot.fileId, entries.get(lot.fileId)?.name ?? lot.fileId);
  }, [layout, entries]);
  // Benches the courier can sit on: the same plan the PropLayer draws.
  useEffect(() => {
    const decor = QUALITY_SETTINGS[quality].decor;
    scene.seats = glb && decor > 0 ? benchSeats([...marketProps(layout), ...planExtras(layout, PLAYER_SCALE), ...planStreetside(layout, PLAYER_SCALE, Math.round(decor / 8))]) : [];
    scene.seated = null;
  }, [layout, quality, glb]);
  useFocusTeleport(layout);

  useEffect(() => {
    // Keep the address in step with the player so a shared link reopens at the same spot (docs/architecture.md section 13).
    const id = window.setInterval(() => {
      const u = new URL(window.location.href);
      // Inside a building the courier stands on the interior stage; the link keeps the door they came through.
      const at = scene.stage ? scene.outside : { x: walkState.x, z: walkState.z, yaw: walkState.yaw };
      u.search = writeWalkLink(u.searchParams, { x: at.x, z: at.z, yaw: at.yaw, night: hour.night > 0.5 }).toString();
      window.history.replaceState(null, "", u);
    }, 1000);
    if (debug) (window as unknown as { __walk: unknown }).__walk = { state: walkState, stats: walkStats, island, world: scene, hour, ride, signs: planDistrictSigns(layout, PLAYER_SCALE), meadows: meadowsFor(layout, 3000), roads: townStreets(layout), junctions: planJunctions(layout), monuments: planMonuments(layout, QUALITY_SETTINGS[useWorldStore.getState().quality].decor), vendors: planVendors(layout, QUALITY_SETTINGS[useWorldStore.getState().quality].decor), harbor, harborDebug, hall: layout.lots.find((l) => l.fileId === layout.landmarks.find((m) => m.kind === "town_hall")?.refId) ?? null };
    return () => window.clearInterval(id);
  }, [debug, island, layout, harbor]);

  const settings = QUALITY_SETTINGS[quality];
  // ?vehicles=0 switches traffic off (A/B for draw-call and frame-time measurements).
  const noVehicles = new URLSearchParams(window.location.search).get("vehicles") === "0";
  return (
    <Canvas
      key={layout.repoId}
      shadows="percentage"
      dpr={settings.dpr}
      camera={{ position: [walkState.x, 5 * PLAYER_SCALE, walkState.z + 8 * PLAYER_SCALE], near: 0.5, far: 1600, fov: 50 }}
      gl={{ antialias: true, preserveDrawingBuffer: debug, toneMapping: NeutralToneMapping }}
      onCreated={({ scene }) => {
        scene.background = new Color(SKY_COLOR);
        scene.fog = new Fog(SKY_COLOR, FOG[0], FOG[1]);
      }}
    >
      <SkyDome radius={LOOKDEV.sky.domeRadius} />
      <DayNight />
      <Lighting follow={walkState} />
      <GroundPlane bounds={layout.bounds} maxDistance={plan.maxDistance} />
      <Water plan={island} fogRange={FOG} />
      <Hills plan={island} seed={seed} />
      {/* Walk mode: ground clicks must not change the focus, which would teleport the courier to that folder. */}
      <Districts districts={layout.districts} interactive={false} />
      <MarketLayer layout={layout} />
      <VendorLayer vendors={vendors} />
      <Roads roads={townStreets(layout)} junctions={junctions} />
      <JunctionLayer junctions={junctions} monuments={monuments} />
      <Skyline layout={layout} />
      <HallClock layout={layout} />
      <mesh
        rotation-x={-Math.PI / 2}
        position={[0, -0.02, 0]}
        visible={false}
        onClick={(e) => {
          // A drag turns the camera; only a real click sets a walk target.
          if (e.delta > 6) return;
          // A mouse captures the pointer for looking (like a game); click-to-walk is for touch and pens.
          if ((e.nativeEvent as PointerEvent).pointerType === "mouse") return;
          clickTarget.x = e.point.x;
          clickTarget.z = e.point.z;
        }}
      >
        <planeGeometry args={[island.width, island.depth]} />
      </mesh>
      <ChunkRenderer layout={layout} onLots={onLots} glb={glb} />
      <Suspense fallback={null}>
        {glb ? <GlbBuildings layout={layout} near={nearLots} far={farLots} /> : <Buildings lots={nearLots} />}
        {glb ? <PropLayer layout={layout} island={island} /> : <DecorLayer layout={layout} />}
        {glb && <WalkAnimals layout={layout} />}
        {glb && <CourierTrikeLayer layout={layout} collision={collision} />}
        {glb && !noVehicles && <VehicleLayer layout={layout} plan={vplan} debug={debug} />}
        <LifeLayer layout={layout} entries={entries} smokeSources={smokeSources} skipAnimals={glb} skipClouds />
      </Suspense>
      <Stars />
      <SkyClouds />
      <SunSky onSun={setSun} />
      <Fireflies />
      <AirLife />
      <StringLights layout={layout} posts={planMarket(layout)?.poles} />
      <HarborLayer plan={harbor} />
      <Dust />
      <MarkerBeacon />
      <Player world={(inside && scene.stageWorld) || collision} island={inside ? null : island} />
      <InteriorStage repo={repo} entries={entries} />
      <Effects sun={sun} walk />
      <QualityGovernor />
      {debug && <RenderStats />}
    </Canvas>
  );
}
