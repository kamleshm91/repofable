"use client";

import { Canvas } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Fog, Color } from "three";
import type { LayoutModel, RepoModel } from "@/types";
import type { TownEntry } from "../townIndex";
import { planCamera, mainDistrict } from "../camera";
import { SKY_COLOR } from "../districtColors";
import { ChunkRenderer } from "./ChunkRenderer";
import { Dust } from "./Dust";
import { clickTarget } from "./input";
import { Player } from "./Player";
import { PLAYER_SCALE, walkState, walkStats } from "./state";

interface Props {
  repo: RepoModel;
  layout: LayoutModel;
  entries: Map<string, TownEntry>;
  showStats: boolean;
  debug: boolean;
}

/** Where the player starts: the square, or the origin. A shared link (?p=x,z&r=yaw) overrides it. */
function startPose(layout: LayoutModel) {
  const sq = layout.landmarks.find((l) => l.kind === "square");
  const p = new URLSearchParams(window.location.search).get("p")?.split(",").map(Number);
  const r = Number(new URLSearchParams(window.location.search).get("r"));
  walkState.x = p && p.length === 2 && p.every(Number.isFinite) ? p[0] : (sq?.x ?? 0);
  walkState.z = p && p.length === 2 && p.every(Number.isFinite) ? p[1] : (sq?.z ?? 0) + 6 * PLAYER_SCALE;
  walkState.yaw = Number.isFinite(r) ? r : 0;
  walkState.vx = walkState.vz = 0;
}

export default function WalkTown({ layout, debug }: Props) {
  const plan = useMemo(() => planCamera(layout.bounds, mainDistrict(layout)), [layout]);
  useMemo(() => startPose(layout), [layout]);

  useEffect(() => {
    // Keep the address in step with the player so a shared link reopens at the same spot (docs/architecture.md section 13).
    const id = window.setInterval(() => {
      const u = new URL(window.location.href);
      u.searchParams.set("p", `${walkState.x.toFixed(1)},${walkState.z.toFixed(1)}`);
      u.searchParams.set("r", walkState.yaw.toFixed(2));
      window.history.replaceState(null, "", u);
    }, 1000);
    if (debug) (window as unknown as { __walk: unknown }).__walk = { state: walkState, stats: walkStats };
    return () => window.clearInterval(id);
  }, [debug]);

  return (
    <Canvas
      key={layout.repoId}
      dpr={[1, 1.5]}
      camera={{ position: [walkState.x, 5 * PLAYER_SCALE, walkState.z + 8 * PLAYER_SCALE], near: 0.5, far: 700, fov: 50 }}
      gl={{ antialias: true, preserveDrawingBuffer: debug }}
      onCreated={({ scene }) => {
        scene.background = new Color(SKY_COLOR);
        scene.fog = new Fog(SKY_COLOR, 90, 170);
      }}
    >
      <hemisphereLight args={["#bfe6ff", "#8ccb5e", 1.1]} />
      <directionalLight position={[40, 80, 30]} intensity={1.6} color="#ffe6b3" />
      <mesh
        rotation-x={-Math.PI / 2}
        position={[0, -0.02, 0]}
        onClick={(e) => {
          // A drag turns the camera; only a real click sets a walk target.
          if (e.delta > 6) return;
          clickTarget.x = e.point.x;
          clickTarget.z = e.point.z;
        }}
      >
        <planeGeometry args={[4000, 4000]} />
        <meshLambertMaterial color="#7fd639" />
      </mesh>
      <ChunkRenderer layout={layout} />
      <Dust />
      <Player layout={layout} maxDistance={plan.maxDistance} />
    </Canvas>
  );
}
