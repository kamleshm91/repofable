"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Color, NeutralToneMapping } from "three";
import { KIND_LIST } from "@/lib/vehicles";
import { LOOKDEV } from "@/world/lookdev";
import { buildRig, disposeVehicleAssets, poseRig } from "@/world/walk/vehicles/models";

/** Look-dev gallery: every vehicle kind in a row, wheels turning and animals walking. `?cw=N` picks the colorway, `?parked=1` shows the parked pose. */
function Row({ colorway, parked }: { colorway: number; parked: boolean }) {
  const rigs = useMemo(() => KIND_LIST.map((k) => buildRig(k, colorway, parked)), [colorway, parked]);
  useEffect(() => () => disposeVehicleAssets(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    rigs.forEach((r) => poseRig(r, t * 6, 6, t, Math.sin(t) * 0.3, 0));
  });
  // Fixed x positions (world units) so the row is laid out without mutation during render.
  const xs = [-40, -26, -14, -5, 2, 10, 28];
  return (
    <group>
      {rigs.map((r, i) => (
        <primitive key={r.kind} object={r.root} position={[xs[i], 0, 0]} rotation={[0, 0.9, 0]} />
      ))}
    </group>
  );
}

export default function Page() {
  const q = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <Canvas shadows camera={{ position: [0, 10, 52], fov: 34 }} gl={{ toneMapping: NeutralToneMapping, preserveDrawingBuffer: true }} onCreated={({ scene }) => (scene.background = new Color(LOOKDEV.palette.skyDay.horizon))}>
        <hemisphereLight args={[LOOKDEV.palette.skyDay.top, LOOKDEV.palette.grass[0], 1.5]} />
        <directionalLight position={[12, 20, 14]} intensity={2.4} color={LOOKDEV.palette.sun} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-40} shadow-camera-right={40} shadow-camera-top={20} shadow-camera-bottom={-20} />
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[120, 60]} />
          <meshToonMaterial color={LOOKDEV.palette.grass[1]} />
        </mesh>
        <Row colorway={Number(q.get("cw") ?? 0)} parked={q.get("parked") === "1"} />
      </Canvas>
    </div>
  );
}
