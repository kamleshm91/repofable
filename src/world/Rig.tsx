"use client";

import { useEffect, useRef } from "react";
import type { LayoutModel } from "@/types";
import { useFrame, useThree } from "@react-three/fiber";
import { MapControls } from "@react-three/drei";
import type { DirectionalLight, PerspectiveCamera } from "three";
import { useWorldStore } from "@/store/world";
import { clampPan, type CameraPlan } from "./camera";
import { TWEEN_SECONDS, constrain, frameBuilding, frameDistrict, frameInterior, frameRoom, frameTown, orbitFromCamera, orbitToPosition, sampleOrbit, type Orbit } from "./framing";
import { fileOf, type FocusTarget } from "./navigation";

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
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target: { x: number; y: number; z: number } } | null;
  useEffect(() => {
    const id = window.setInterval(() => {
      const { calls, triangles } = gl.info.render;
      const t = controls?.target;
      (window as unknown as { __renderStats?: unknown }).__renderStats = {
        calls,
        triangles,
        memory: { geometries: gl.info.memory.geometries, textures: gl.info.memory.textures },
        camera: [camera.position.x, camera.position.y, camera.position.z],
        target: t ? [t.x, t.y, t.z] : null,
      };
    }, 500);
    return () => window.clearInterval(id);
  }, [gl, camera, controls]);
  return null;
}

/** Width the code panel covers on desktop (it is a full-screen overlay below `md`, 768 px). Keep in step with CodePanel's classes. */
export function panelWidth(viewportWidth: number): number {
  return viewportWidth >= 768 ? Math.min(540, viewportWidth * 0.48) : 0;
}

/** While the code panel is open, shift the picture left so the focused thing sits in the visible part, not under the panel. */
export function PanelViewOffset() {
  const open = useWorldStore((s) => fileOf(s.focus) !== null);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  useEffect(() => {
    const cam = camera as PerspectiveCamera;
    const shift = open ? panelWidth(size.width) / 2 : 0;
    if (shift > 0) cam.setViewOffset(size.width, size.height, shift, 0, size.width, size.height);
    else cam.clearViewOffset();
    return () => cam.clearViewOffset();
  }, [open, camera, size.width, size.height]);
  return null;
}

interface Tween {
  from: Orbit;
  to: Orbit;
  progress: number;
}

interface OrbitControlsLike {
  target: { x: number; y: number; z: number; set: (x: number, y: number, z: number) => void };
  update: () => void;
  addEventListener: (type: string, fn: () => void) => void;
  removeEventListener: (type: string, fn: () => void) => void;
}

/**
 * Flies the camera to whatever the store's focus asks for. Every flight starts from the camera's
 * real current pose, so a new click mid-flight simply redirects it, and user input cancels it.
 * The end pose always goes through `constrain`, so it cannot be under the ground or out of range.
 */
export function CameraRig({ plan, layout }: { plan: CameraPlan; layout: LayoutModel }) {
  const camera = useThree((s) => s.camera);
  const store = useThree((s) => s.get);
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsLike | null;
  const tween = useRef<Tween | null>(null);

  useEffect(() => {
    if (!controls) return;
    const current = (): Orbit => orbitFromCamera([camera.position.x, camera.position.y, camera.position.z], [controls.target.x, controls.target.y, controls.target.z]);
    const aspectNow = (panelOpen: boolean) => {
      const { width, height } = store().size; // read at flight time so a resized window is respected
      return (width - (panelOpen ? panelWidth(width) : 0)) / Math.max(1, height);
    };
    const destination = (focus: FocusTarget, from: Orbit): Orbit | null => {
      if (focus.kind === "town") return frameTown(plan, from.azimuth);
      if (focus.kind === "district") {
        const d = layout.districts.find((x) => x.folderId === focus.id);
        return d ? frameDistrict(d, plan, aspectNow(false), from) : null;
      }
      const fileId = focus.kind === "building" ? focus.id : focus.fileId;
      const lot = layout.lots.find((x) => x.fileId === fileId);
      if (!lot) return null;
      const interior = useWorldStore.getState().interior;
      if (interior && interior.fileId === fileId) {
        const room = focus.kind === "room" ? interior.rooms.find((r) => r.id === focus.id) : undefined;
        return room ? frameRoom(room, lot, plan, aspectNow(true)) : frameInterior(interior, lot, plan, aspectNow(true));
      }
      // Interior not loaded yet (or this file has none): look at the outside of the house.
      return frameBuilding(lot, plan, aspectNow(true), from);
    };
    const fly = (focus: FocusTarget) => {
      const from = current();
      const to = destination(focus, from);
      tween.current = to ? { from, to, progress: 0 } : null;
    };
    const cancel = () => {
      tween.current = null;
    };
    controls.addEventListener("start", cancel);
    const unsubscribe = useWorldStore.subscribe((state, prev) => {
      // The interior arrives a moment after the click, so its appearance re-aims the flight at the inside.
      if (state.focus !== prev.focus || state.interior !== prev.interior) fly(state.focus);
    });
    return () => {
      controls.removeEventListener("start", cancel);
      unsubscribe();
      tween.current = null;
    };
  }, [controls, camera, store, plan, layout]);

  useFrame((_, delta) => {
    const t = tween.current;
    if (!t || !controls) return;
    t.progress = Math.min(1, t.progress + Math.min(delta, 0.1) / TWEEN_SECONDS); // a long frame must not skip the animation
    const pose = constrain(sampleOrbit(t.from, t.to, t.progress), plan);
    const [x, y, z] = orbitToPosition(pose);
    camera.position.set(x, y, z);
    controls.target.set(pose.target[0], pose.target[1], pose.target[2]);
    controls.update();
    if (t.progress >= 1) tween.current = null;
  });

  return null;
}
