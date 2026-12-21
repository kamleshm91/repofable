"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MapControls } from "@react-three/drei";
import type { DirectionalLight } from "three";
import { useWorldStore } from "@/store/world";
import { clampPan, type CameraPlan } from "./camera";

interface Pannable {
  target: { x: number; y: number; z: number; set: (x: number, y: number, z: number) => void };
  object: { position: { x: number; z: number } };
}

export function CameraControls({ plan }: { plan: CameraPlan }) {
  return (
    <MapControls
      makeDefault
      zoomToCursor
      enableDamping
      dampingFactor={0.12}
      minDistance={plan.minDistance}
      maxDistance={plan.maxDistance}
      maxPolarAngle={plan.maxPolarAngle}
      screenSpacePanning={false}
      onChange={(e) => {
        // Keep the look-at point inside the town; move the camera by the same amount so the view does not jump.
        const controls = e?.target as unknown as Pannable | undefined;
        if (!controls) return;
        const t = controls.target;
        const clamped = clampPan(t, plan.panLimit);
        if (clamped.x === t.x && clamped.z === t.z) return;
        controls.object.position.x += clamped.x - t.x;
        controls.object.position.z += clamped.z - t.z;
        t.set(clamped.x, t.y, clamped.z);
      }}
    />
  );
}

/** Hemisphere fill plus one directional light whose shadow box follows what the camera looks at. */
export function Lighting() {
  const light = useRef<DirectionalLight>(null);
  const controls = useThree((s) => s.controls) as { target: { x: number; z: number } } | null;
  const camera = useThree((s) => s.camera);

  useFrame(() => {
    const l = light.current;
    if (!l) return;
    const tx = controls?.target.x ?? 0;
    const tz = controls?.target.z ?? 0;
    const distance = Math.hypot(camera.position.x - tx, camera.position.y, camera.position.z - tz);
    // Shadows cover only the area around the view: a whole-town shadow map would be too blurry up close.
    const extent = Math.min(700, Math.max(40, distance * 0.8));
    l.position.set(tx + 0.5 * extent, 0.9 * extent, tz + 0.35 * extent);
    l.target.position.set(tx, 0, tz);
    l.target.updateMatrixWorld();
    const cam = l.shadow.camera;
    if (cam.right !== extent) {
      cam.left = -extent;
      cam.right = extent;
      cam.top = extent;
      cam.bottom = -extent;
      cam.near = 1;
      cam.far = extent * 4;
      cam.updateProjectionMatrix();
    }
  });

  return (
    <>
      <hemisphereLight args={["#ffffff", "#b8a98a", 1.1]} />
      <directionalLight ref={light} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.05} />
    </>
  );
}

/** Frame counter for ?stats=1; reports once per second. */
export function FpsMeter() {
  const frames = useRef(0);
  const last = useRef(0);
  useFrame(({ clock }) => {
    frames.current++;
    const now = clock.elapsedTime;
    if (now - last.current >= 1) {
      useWorldStore.getState().setFps(Math.round(frames.current / (now - last.current)));
      frames.current = 0;
      last.current = now;
    }
  });
  return null;
}

/** Exposes draw calls and triangles on window for ?debug=1 (used to verify instancing). */
export function RenderStats() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const id = window.setInterval(() => {
      const { calls, triangles } = gl.info.render;
      (window as unknown as { __renderStats?: unknown }).__renderStats = { calls, triangles };
    }, 500);
    return () => window.clearInterval(id);
  }, [gl]);
  return null;
}
