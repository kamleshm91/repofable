"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, GodRays, N8AO, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useEffect, useMemo, useRef } from "react";
import { NeutralToneMapping, type Mesh } from "three";
import { useWorldStore } from "@/store/world";
import type { LayoutModel, RepoModel } from "@/types";
import type { TownEntry } from "./townIndex";
import { DecorLayer } from "./DecorLayer";
import { snapshot } from "./snapshot";
import { Dependencies } from "./Dependencies";
import { LifeLayer } from "./LifeLayer";
import { Roads } from "./Roads";
import { Stars } from "./walk/Stars";
import { PropLayer } from "./walk/PropLayer";
import { WalkAnimals } from "./walk/WalkAnimals";
import { chimneyWorld } from "./walk/buildingKit";
import { OrbitBuildings } from "./OrbitBuildings";
import { Buildings, FocusMarker, HoverHighlight } from "./Buildings";
import { FOV_DEGREES, mainDistrict, planCamera } from "./camera";
import { SKY_COLOR } from "./districtColors";
import { DistrictLabels, Districts, GroundPlane, Plaza } from "./Ground";
import { Interior } from "./Interior";
import { QUALITY_SETTINGS } from "./quality";
import { LOOKDEV } from "./lookdev";
import { Grade, WalkDepthOfField } from "./walk/Grade";
import { DayNight, CameraControls, CameraRig, FpsMeter, Lighting, PanelViewOffset, QualityGovernor, RenderStats, SkyDome } from "./Rig";

interface TownProps {
  repo: RepoModel;
  layout: LayoutModel;
  entries: Map<string, TownEntry>;
  showStats: boolean;
  debug: boolean;
}

/** Post effects by tier (walk scene only: god rays, depth of field on high, colour grade and vignette on high and medium): ambient occlusion (N8AO) and bloom on high, bloom alone on medium, none on low (art-direction section 12). */
const P = LOOKDEV.post;

export function Effects({ sun, walk = false }: { sun?: Mesh | null; walk?: boolean } = {}) {
  const quality = useWorldStore((s) => s.quality);
  const { ao, bloom } = QUALITY_SETTINGS[quality];
  if (ao) {
    return (
      <EffectComposer key="ao" multisampling={0} autoClear={!sun}>
        {/* Radius is in world units (a house is 5 to 15 wide): soft contact shadow under roof eaves, between houses and at tree feet. */}
        <N8AO aoRadius={P.ao.radius} distanceFalloff={P.ao.distanceFalloff} intensity={P.ao.intensity} quality="medium" halfRes color={P.ao.color} />
        {sun ? <GodRays sun={sun} {...P.godRays} blur /> : <></>}
        {walk ? <WalkDepthOfField /> : <></>}
        <Bloom intensity={P.bloom.intensity} luminanceThreshold={P.bloom.luminanceThreshold} mipmapBlur />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        <Grade />
        <Vignette offset={P.vignette.offset} darkness={P.vignette.darkness} />
      </EffectComposer>
    );
  }
  if (bloom) {
    return (
      <EffectComposer key="bloom" multisampling={0} autoClear={!sun}>
        {sun ? <GodRays sun={sun} {...P.godRays} blur /> : <></>}
        <Bloom intensity={P.bloom.intensity} luminanceThreshold={P.bloom.luminanceThreshold} mipmapBlur />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        <Grade />
        <Vignette offset={P.vignette.offset} darkness={P.vignette.darkness} />
      </EffectComposer>
    );
  }
  return null;
}

/** Lets the UI save the current view as a PNG. The scene is rendered again on request, because the canvas does not keep its buffer. */
function SnapshotBridge() {
  const gl = useThree((s) => s.gl);
  const pending = useRef<Array<(b: Blob | null) => void>>([]);
  useEffect(() => {
    // The PNG is taken right after the composer has drawn the frame (priority 2 runs after the composer's priority 1), so it includes
    // post effects, grade and depth of field exactly as on screen.
    snapshot.capture = () => new Promise((resolve) => pending.current.push(resolve));
    return () => {
      snapshot.capture = null;
    };
  }, []);
  useFrame(() => {
    if (!pending.current.length) return;
    const waiting = pending.current.splice(0);
    gl.domElement.toBlob((blob) => waiting.forEach((r) => r(blob)), "image/png");
  }, 2);
  return null;
}

export default function Town({ repo, layout, entries, showStats, debug }: TownProps) {
  const plan = useMemo(() => planCamera(layout.bounds, mainDistrict(layout)), [layout]);
  const quality = useWorldStore((s) => s.quality);
  const settings = QUALITY_SETTINGS[quality];
  const models = useWorldStore((s) => s.buildingModels);
  // Chimney smoke from the GLB houses' chimney sockets (the whole town, capped by the tier).
  const smokeSources = useMemo(() => (models === "box" ? undefined : layout.lots.flatMap((l) => chimneyWorld(l) ?? [])), [models, layout]);
  return (
    // Keyed by repo so a different town gets fresh controls and lights.
    <Canvas
      key={layout.repoId}
      shadows="percentage"
      dpr={settings.dpr}
      camera={{ position: plan.position, near: plan.near, far: plan.far, fov: FOV_DEGREES }}
      gl={{ antialias: true, preserveDrawingBuffer: debug, toneMapping: NeutralToneMapping }}
    >
      <SkyDome radius={plan.far * 0.6} />
      <fog attach="fog" args={[SKY_COLOR, plan.maxDistance * 1.1, plan.maxDistance * 2.6]} />
      <DayNight />
      <Stars radius={plan.far * 0.55} />
      <Lighting />
      <CameraControls plan={plan} />
      <PanelViewOffset />
      <CameraRig plan={plan} layout={layout} />
      <GroundPlane bounds={layout.bounds} maxDistance={plan.maxDistance} />
      <Districts districts={layout.districts} />
      <Plaza layout={layout} />
      <Roads roads={layout.roads} />
      <DistrictLabels districts={layout.districts} />
      <Suspense fallback={null}>
        {models === "box" ? <Buildings lots={layout.lots} /> : <OrbitBuildings layout={layout} />}
        {models === "box" ? <DecorLayer layout={layout} /> : <PropLayer layout={layout} island={null} />}
        {models !== "box" && <WalkAnimals layout={layout} />}
        <LifeLayer layout={layout} entries={entries} smokeSources={smokeSources} skipAnimals={models !== "box"} skipClouds={models !== "box"} />
      </Suspense>
      <Dependencies lots={layout.lots} />
      <Interior repo={repo} entries={entries} />
      <HoverHighlight entries={entries} />
      <FocusMarker entries={entries} />
      <Effects />
      <QualityGovernor />
      <SnapshotBridge />
      {showStats && <FpsMeter />}
      {debug && <RenderStats />}
    </Canvas>
  );
}
