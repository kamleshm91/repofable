"use client";

import { Canvas, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, SSAO, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useEffect, useMemo } from "react";
import { NeutralToneMapping } from "three";
import { useWorldStore } from "@/store/world";
import type { LayoutModel, RepoModel } from "@/types";
import type { TownEntry } from "./townIndex";
import { DecorLayer } from "./DecorLayer";
import { snapshot } from "./snapshot";
import { Dependencies } from "./Dependencies";
import { LifeLayer } from "./LifeLayer";
import { Roads } from "./Roads";
import { Buildings, FocusMarker, HoverHighlight } from "./Buildings";
import { FOV_DEGREES, mainDistrict, planCamera } from "./camera";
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

/** Lets the UI save the current view as a PNG. The scene is rendered again on request, because the canvas does not keep its buffer. */
function SnapshotBridge() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    snapshot.capture = () => {
      gl.render(scene, camera);
      return new Promise((resolve) => gl.domElement.toBlob(resolve, "image/png"));
    };
    return () => {
      snapshot.capture = null;
    };
  }, [gl, scene, camera]);
  return null;
}

export default function Town({ repo, layout, entries, showStats, debug }: TownProps) {
  const plan = useMemo(() => planCamera(layout.bounds, mainDistrict(layout)), [layout]);
  const quality = useWorldStore((s) => s.quality);
  const settings = QUALITY_SETTINGS[quality];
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
      <Lighting />
      <CameraControls plan={plan} />
      <PanelViewOffset />
      <CameraRig plan={plan} layout={layout} />
      <GroundPlane bounds={layout.bounds} maxDistance={plan.maxDistance} />
      <Districts districts={layout.districts} />
      <Plaza landmarks={layout.landmarks} />
      <Roads roads={layout.roads} />
      <DistrictLabels districts={layout.districts} />
      <Suspense fallback={null}>
        <Buildings lots={layout.lots} entries={entries} />
        <DecorLayer layout={layout} />
        <LifeLayer layout={layout} entries={entries} />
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
