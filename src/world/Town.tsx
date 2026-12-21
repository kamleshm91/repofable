"use client";

import { Canvas } from "@react-three/fiber";
import { useMemo } from "react";
import type { LayoutModel, RepoModel } from "@/types";
import type { TownEntry } from "./townIndex";
import { Buildings, FocusMarker, HoverHighlight } from "./Buildings";
import { Interior } from "./Interior";
import { planCamera } from "./camera";
import { SKY_COLOR } from "./districtColors";
import { DistrictLabels, Districts, GroundPlane, Plaza } from "./Ground";
import { CameraControls, CameraRig, FpsMeter, Lighting, PanelViewOffset, RenderStats } from "./Rig";

interface TownProps {
  repo: RepoModel;
  layout: LayoutModel;
  entries: Map<string, TownEntry>;
  showStats: boolean;
  debug: boolean;
}

export default function Town({ repo, layout, entries, showStats, debug }: TownProps) {
  const plan = useMemo(() => planCamera(layout.bounds), [layout.bounds]);
  return (
    // Keyed by repo so a different town gets fresh controls and lights.
    <Canvas
      key={layout.repoId}
      shadows="percentage"
      dpr={[1, 2]}
      camera={{ position: plan.position, near: plan.near, far: plan.far, fov: 45 }}
      gl={{ antialias: true, preserveDrawingBuffer: debug }}
    >
      <color attach="background" args={[SKY_COLOR]} />
      <fog attach="fog" args={[SKY_COLOR, plan.maxDistance * 1.2, plan.far]} />
      <Lighting />
      <CameraControls plan={plan} />
      <PanelViewOffset />
      <CameraRig plan={plan} layout={layout} />
      <GroundPlane bounds={layout.bounds} />
      <Districts districts={layout.districts} />
      <Plaza landmarks={layout.landmarks} />
      <DistrictLabels districts={layout.districts} />
      <Buildings lots={layout.lots} />
      <Interior repo={repo} entries={entries} />
      <HoverHighlight entries={entries} />
      <FocusMarker entries={entries} />
      {showStats && <FpsMeter />}
      {debug && <RenderStats />}
    </Canvas>
  );
}
