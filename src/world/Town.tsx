"use client";

import { Canvas } from "@react-three/fiber";
import { Bloom, EffectComposer, SSAO, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useMemo } from "react";
import { NeutralToneMapping } from "three";
import { useWorldStore } from "@/store/world";
import type { LayoutModel, RepoModel } from "@/types";
import type { TownEntry } from "./townIndex";
import { DecorLayer } from "./DecorLayer";
import { LifeLayer } from "./LifeLayer";
import { Roads } from "./Roads";
import { Buildings, FocusMarker, HoverHighlight } from "./Buildings";
import { planCamera } from "./camera";
import { SKY_COLOR } from "./districtColors";
import { DistrictLabels, Districts, GroundPlane, Plaza } from "./Ground";
import { Interior } from "./Interior";
import { QUALITY_SETTINGS } from "./quality";
import { DayNight, CameraControls, CameraRig, FpsMeter, Lighting, PanelViewOffset, QualityGovernor, RenderStats, SkyDome } from "./Rig";

interface TownProps {
  repo: RepoModel;
  layout: LayoutModel;
  entries: Map<string, TownEntry>;
  showStats: boolean;
  debug: boolean;
}

/** Post effects by tier: SSAO and bloom on high, bloom alone on medium, none on low (art-direction section 12). */
function Effects() {
  const quality = useWorldStore((s) => s.quality);
  const { ssao, bloom } = QUALITY_SETTINGS[quality];
  if (ssao) {
    return (
      <EffectComposer key="ssao" enableNormalPass multisampling={0}>
        <SSAO samples={16} radius={0.12} intensity={14} luminanceInfluence={0.6} worldDistanceThreshold={80} worldDistanceFalloff={40} worldProximityThreshold={6} worldProximityFalloff={3} />
        <Bloom intensity={0.25} luminanceThreshold={0.92} mipmapBlur />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      </EffectComposer>
    );
  }
  if (bloom) {
    return (
      <EffectComposer key="bloom" multisampling={0}>
        <Bloom intensity={0.25} luminanceThreshold={0.92} mipmapBlur />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      </EffectComposer>
    );
  }
  return null;
}

export default function Town({ repo, layout, entries, showStats, debug }: TownProps) {
  const plan = useMemo(() => planCamera(layout.bounds), [layout.bounds]);
  const quality = useWorldStore((s) => s.quality);
  const settings = QUALITY_SETTINGS[quality];
  return (
    // Keyed by repo so a different town gets fresh controls and lights.
    <Canvas
      key={layout.repoId}
      shadows="percentage"
      dpr={settings.dpr}
      camera={{ position: plan.position, near: plan.near, far: plan.far, fov: 45 }}
      gl={{ antialias: true, preserveDrawingBuffer: debug, toneMapping: NeutralToneMapping }}
    >
      <SkyDome radius={plan.far * 0.6} />
      <fog attach="fog" args={[SKY_COLOR, plan.maxDistance * 0.9, plan.maxDistance * 2.4]} />
      <DayNight />
      <Lighting />
      <CameraControls plan={plan} />
      <PanelViewOffset />
      <CameraRig plan={plan} layout={layout} />
      <GroundPlane bounds={layout.bounds} />
      <Districts districts={layout.districts} />
      <Plaza landmarks={layout.landmarks} />
      <Roads roads={layout.roads} />
      <DistrictLabels districts={layout.districts} />
      <Suspense fallback={null}>
        <Buildings lots={layout.lots} entries={entries} />
        <DecorLayer layout={layout} />
        <LifeLayer layout={layout} entries={entries} />
      </Suspense>
      <Interior repo={repo} entries={entries} />
      <HoverHighlight entries={entries} />
      <FocusMarker entries={entries} />
      <Effects />
      <QualityGovernor />
      {showStats && <FpsMeter />}
      {debug && <RenderStats />}
    </Canvas>
  );
}
