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
import { townDoorPaths } from "../doorPaths";
import { DayNight, Lighting, QualityGovernor, RenderStats, SkyDome } from "../Rig";
import { hash32 } from "@/lib/layout/random";
import type { TownEntry } from "../townIndex";
import { Effects } from "../Town";
import { LOOKDEV } from "../lookdev";
import { pushOut } from "../stream/collision";
import { ChunkRenderer } from "./ChunkRenderer";
import { Dust } from "./Dust";
import { MarkerBeacon } from "./MarkerBeacon";
import { GlbBuildings } from "./GlbBuildings";
import { InteriorStage } from "./InteriorStage";
import { world as scene } from "./interactions";
import { arrivalAt, useFocusTeleport } from "./teleport";
import { Fireflies } from "./Fireflies";
import { AirLife } from "./AirLife";
import { StringLights } from "./StringLights";
import { MarketLayer } from "./MarketLayer";
import { VendorLayer } from "./VendorLayer";
import { JunctionLayer } from "./JunctionLayer";
import { AddressLayer } from "./AddressLayer";
import { numberPlaque } from "./numberPlaque";
import { planAddresses } from "../addresses";
import { TurningCircleLayer } from "./TurningCircleLayer";
import { planJunctions } from "../junctionPlan";
import { planMonuments } from "../monumentPlan";
import { planVendors } from "./vendorPlan";
import { planMarket, planMarkets } from "../marketPlan";
import { HarborLayer, harborDebug } from "./HarborLayer";
import { planHarbor } from "./harborPlan";
import { parseWalkLink, writeWalkLink } from "./shareLink";
import { chimneyWorld } from "./buildingKit";
import { PropLayer } from "./PropLayer";
import { VehicleLayer } from "./vehicles/VehicleLayer";
import { CourierTrikeLayer } from "./vehicles/CourierTrikeLayer";
import { planWalkScene } from "./scenePlan";
import { WalkAnimals } from "./WalkAnimals";
import { FeedFx } from "./FeedFx";
import { WaterFx } from "./WaterFx";
import { FountainWater } from "./FountainWater";
import { planFountains } from "./fountains";
import { indexBeds, watering } from "./watering";
import { indexFruit, orchard } from "../fruit";
import { planBeach } from "./beachPlan";
import { planShops } from "../shops";
import { shopping } from "./shopping";
import { openWallet, purse } from "./wallet";
import { FruitLayer } from "./FruitLayer";
import { feeding } from "./feeding";
import { herdHandle } from "./herd";
import type { Mesh } from "three";
import { hour } from "../daynight";
import { Stars } from "./Stars";
import { SkyClouds } from "./SkyClouds";
import { SunSky } from "./SunSky";
import { allProps, marketProps, planDistrictSigns, planExtras, planStreetside, planWindmill } from "./propPlan";
import { Hills } from "./Hills";
import { benchSeats } from "./bench";
import { clickTarget } from "./input";
import { Player } from "./Player";
import { Skyline } from "./Skyline";
import { HallClock } from "./HallClock";
import { kerb, ride } from "./ride";
import { PLAYER_SCALE, walkState, walkStats } from "./state";
import { Water } from "./Water";
import { setMapInfo } from "./mapInfo";
import { planMapPois } from "../mapPois";
import { buildRoadGraph } from "../roadGraph";
import { legClear } from "../life";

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
  const { collision, vplan, vendors, monuments, circles, boards } = useMemo(() => planWalkScene(layout, QUALITY_SETTINGS[quality].decor, glb, island), [layout, quality, glb, island]);
  // Every fountain's running water (D-112): the kit's fountains among the props, and the docs and examples monuments at crossroads.
  const fountains = useMemo(() => planFountains(glb && QUALITY_SETTINGS[quality].decor > 0 ? allProps(layout, QUALITY_SETTINGS[quality].decor) : [], monuments), [layout, quality, glb, monuments]);
  // A vehicle the courier hops off on a carriageway pulls over to the kerb, clear of houses and scenery.
  useEffect(() => {
    const streets = townStreets(layout);
    kerb.pullOver = (x, z, heading, kind) => kerbPose(streets, x, z, heading, KINDS[kind].halfWidth, KINDS[kind].length, (px, pz, r) => collision.near(px, pz, r).some((f) => pushOut(f, px, pz, r) !== null) || !isOnIsland(island, px, pz));
    return () => {
      kerb.pullOver = null;
    };
  }, [layout, collision, island]);
  const addresses = useMemo(() => planAddresses(layout), [layout]);
  const hallId = useMemo(() => layout.landmarks.find((l) => l.kind === "town_hall")?.refId, [layout]);
  const doorPaths = useMemo(() => townDoorPaths(layout), [layout]);
  const smokeSources = useMemo(() => (glb ? nearLots.flatMap((l) => chimneyWorld(l, l.fileId === hallId) ?? []) : undefined), [glb, nearLots, hallId]);
  useMemo(() => startPose(layout), [layout]);
  const inside = useWorldStore((s) => s.walk.inside);
  useEffect(() => {
    useWorldStore.getState().setWalk({ mode: true, prompt: null, entering: null, inside: null, aerial: false, view: "third" });
    // A new town's animals start hungry (D-106).
    feeding.entries.clear();
    feeding.trail.length = 0;
    // A shared night link opens at night; the store is written here, not during render.
    // Day mode (full daylight) unless the link asked for night (D-100); the day cycle is a choice in the menu.
    if (parseWalkLink(new URLSearchParams(window.location.search)).night) useWorldStore.getState().setNight(true);
    else useWorldStore.getState().setNoon(true);
    scene.stage = null;
    scene.stageWorld = null;
    return () => {
      useWorldStore.getState().setCycle(false);
      useWorldStore.getState().setWalk({ mode: false, prompt: null, entering: null, inside: null });
    };
  }, [layout]);
  useEffect(() => {
    for (const lot of layout.lots) scene.names.set(lot.fileId, entries.get(lot.fileId)?.name ?? lot.fileId);
    // The courier's wallet for this town (D-122): tips and fees are paid by each house's file size.
    purse.bytes.clear();
    for (const lot of layout.lots) purse.bytes.set(lot.fileId, entries.get(lot.fileId)?.bytes ?? 0);
    openWallet(layout.repoId, layout.lots.map((l) => l.fileId));
    scene.addresses.clear();
    for (const [id, a] of addresses) scene.addresses.set(id, `${a.number} ${a.street}`);
  }, [layout, entries, addresses]);
  // The maps (D-101): every icon comes from the plan the scene itself stands on; the street graph is what routes are found on.
  useEffect(() => {
    const [market = null, ...squares] = planMarkets(layout);
    const hallLot = layout.lots.find((l) => l.fileId === hallId);
    const door = hallLot ? arrivalAt(hallLot, true) : null;
    const decor = QUALITY_SETTINGS[quality].decor;
    const mill = glb && decor > 0 ? planWindmill(layout, island) : null;
    setMapInfo({
      pois: planMapPois({
        market,
        squares,
        hall: door && hallLot ? { x: door.x, z: door.z, name: entries.get(hallLot.fileId)?.name ?? hallLot.fileId } : null,
        vendors,
        monuments,
        pads: vplan.pads,
        pier: harbor.pier,
        windmill: mill,
        greens: layout.landmarks
          .filter((l) => l.kind === "green")
          .map((l) => ({ id: l.id, x: l.x, z: l.z, folder: layout.districts.find((d) => d.folderId === l.refId)?.label ?? "" })),
      }),
      graph: buildRoadGraph(townStreets(layout)),
      leg: legClear(layout.lots),
      island: { width: island.width, depth: island.depth, radius: island.radius },
      market: market ? { x: market.x, z: market.z, r: market.radius, outline: market.outline } : null,
      squares: squares.map((q) => ({ x: q.x, z: q.z, r: q.radius, outline: q.outline })),
    });
  }, [layout, hallId, quality, glb, island, entries, vendors, monuments, vplan, harbor]);
  // Benches the courier can sit on: the same plan the PropLayer draws.
  useEffect(() => {
    const decor = QUALITY_SETTINGS[quality].decor;
    scene.seats = glb && decor > 0 ? benchSeats([...marketProps(layout), ...planExtras(layout, PLAYER_SCALE), ...planStreetside(layout, PLAYER_SCALE, Math.round(decor / 8))]) : [];
    scene.seated = null;
    // Flowerbeds the courier can water: every bed the PropLayer draws at this quality (D-110).
    watering.index = indexBeds(glb && decor > 0 ? allProps(layout, decor) : []);
    watering.entries.clear();
    // Fruit the courier can pick (D-118): the fruit trees', the beach bananas' and the palms' coconuts.
    orchard.index = indexFruit(glb && decor > 0 ? [...allProps(layout, decor), ...planBeach(layout, decor)] : []);
    orchard.picked.clear();
    // Shops the courier can be served at (D-121): every market stall, kiosk and cart.
    shopping.shops = planShops(layout, decor);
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
    if (debug) (window as unknown as { __walk: unknown }).__walk = { feeding, watering, orchard, herd: herdHandle, market: planMarket(layout), markets: planMarkets(layout), pads: vplan.pads, boards, addresses, plaques: () => layout.lots.map((l) => ({ fileId: l.fileId, at: numberPlaque(l, l.fileId === hallId) })), state: walkState, stats: walkStats, shopping, purse, island, world: scene, hour, ride, signs: planDistrictSigns(layout, PLAYER_SCALE), meadows: meadowsFor(layout, 3000), roads: townStreets(layout), junctions: planJunctions(layout), monuments: planMonuments(layout, QUALITY_SETTINGS[useWorldStore.getState().quality].decor), vendors: planVendors(layout, QUALITY_SETTINGS[useWorldStore.getState().quality].decor), harbor, harborDebug, hall: layout.lots.find((l) => l.fileId === layout.landmarks.find((m) => m.kind === "town_hall")?.refId) ?? null };
    return () => window.clearInterval(id);
  }, [debug, island, layout, harbor, boards, addresses, hallId, vplan]);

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
      <Roads roads={townStreets(layout)} junctions={junctions} circles={circles} pads={vplan.pads} doorPaths={doorPaths} />
      <TurningCircleLayer circles={circles} />
      <JunctionLayer junctions={junctions} monuments={monuments} />
      <AddressLayer boards={boards} addresses={addresses} lots={layout.lots} hallId={hallId} scale={PLAYER_SCALE} />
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
        {glb && <FruitLayer />}
        {glb && <WalkAnimals layout={layout} />}
        {glb && <FeedFx />}
        {glb && <WaterFx />}
        {glb && <FountainWater spots={fountains} />}
        {glb && <CourierTrikeLayer layout={layout} collision={collision} />}
        {glb && !noVehicles && <VehicleLayer plan={vplan} debug={debug} layout={layout} />}
        <LifeLayer layout={layout} entries={entries} smokeSources={smokeSources} skipAnimals={glb} skipClouds />
      </Suspense>
      <Stars />
      <SkyClouds />
      <SunSky onSun={setSun} />
      <Fireflies />
      <AirLife />
      {planMarkets(layout).map((p) => (
        <StringLights key={`${p.x},${p.z}`} layout={layout} posts={p.poles} at={p} />
      ))}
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
