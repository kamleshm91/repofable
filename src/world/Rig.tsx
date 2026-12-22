"use client";

import { useEffect, useMemo, useRef } from "react";
import type { LayoutModel } from "@/types";
import { useFrame, useThree } from "@react-three/fiber";
import { MapControls } from "@react-three/drei";
import { BackSide, Color, ShaderMaterial, type DirectionalLight, type Group, type HemisphereLight, type PerspectiveCamera } from "three";
import { useWorldStore } from "@/store/world";
import { TOWN_POLAR, clampPan, type CameraPlan } from "./camera";
import { TWEEN_SECONDS, constrain, frameBuilding, frameDistrict, frameInterior, frameRoom, frameTown, orbitFromCamera, orbitToPosition, sampleOrbit, type Orbit } from "./framing";
import { fileOf, type FocusTarget } from "./navigation";
import { lifeStats } from "./LifeLayer";
import { PALETTE } from "./palette";
import { LOOKDEV } from "./lookdev";
import { DAY_SECONDS, START_HOUR, hour, lightDirAt, lookAt, nightAt, stepNight } from "./daynight";
import { QUALITY_SETTINGS, judgeWindow, type GovernorState } from "./quality";

interface Pannable {
  target: { x: number; y: number; z: number; set: (x: number, y: number, z: number) => void };
  object: { position: { x: number; z: number } };
}

/** True while a camera flight runs; the polar lock is lifted so flights can reach interior angles. */
const rigState = { flying: false };

interface PolarLimited {
  minPolarAngle: number;
  maxPolarAngle: number;
  target: { set: (x: number, y: number, z: number) => void };
  update: () => void;
}

export function CameraControls({ plan }: { plan: CameraPlan }) {
  const ref = useRef<PolarLimited>(null);
  const interiorOpen = useRef(false);
  // The camera opens on the main district, not the origin; the controls must look at the same point.
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.target.set(plan.target[0], plan.target[1], plan.target[2]);
    c.update();
  }, [plan]);
  // The town view keeps one fixed tilt. Inside a building, and during a flight, the tilt is free.
  useFrame(() => {
    const c = ref.current;
    if (!c) return;
    interiorOpen.current = useWorldStore.getState().interior !== null;
    const free = rigState.flying || interiorOpen.current;
    c.minPolarAngle = free ? 0.05 : TOWN_POLAR;
    c.maxPolarAngle = free ? plan.maxPolarAngle : TOWN_POLAR;
  });
  return (
    <MapControls
      ref={ref as never}
      makeDefault
      zoomToCursor
      enableDamping
      dampingFactor={0.12}
      minDistance={plan.minDistance}
      maxDistance={plan.maxDistance}
      minPolarAngle={TOWN_POLAR}
      maxPolarAngle={TOWN_POLAR}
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

/** Eases the town between day and night when the HUD toggle changes, and publishes the look for lights, sky, fog and windows. */
export function DayNight() {
  const scene = useThree((s) => s.scene);
  const applied = useRef(-1);
  const wasCycle = useRef(false);
  useFrame((_, delta) => {
    const st = useWorldStore.getState();
    const dt = Math.min(delta, 0.1);
    if (st.cycle !== wasCycle.current) {
      wasCycle.current = st.cycle;
      // Starting the cycle continues from what is on screen: a morning when it is day, late evening when it is night.
      if (st.cycle) hour.tod = hour.night > 0.5 ? 21 : START_HOUR;
    }
    // Photo mode pins the clock to the slider's hour; it uses the same light path as the automatic cycle.
    const pinned = st.photo.on && st.photo.hour !== null;
    const clock = st.cycle || pinned || st.noon;
    hour.cycle = clock;
    if (st.noon && !pinned) hour.tod = 12;
    if (pinned) hour.tod = st.photo.hour as number;
    if (clock) {
      // Reduced motion keeps the clock still instead of sweeping the light across the town.
      if (!pinned && !st.noon && !st.reducedMotion) hour.tod = (hour.tod + (dt * 24) / DAY_SECONDS) % 24;
      hour.night = nightAt(hour.tod);
      hour.sun = lightDirAt(hour.tod, hour.night);
    } else {
      hour.night = stepNight(hour.night, st.night ? 1 : 0, dt);
      hour.sun = [0.5, 0.9, 0.35];
    }
    if (hour.night === applied.current) return;
    applied.current = hour.night;
    hour.look = lookAt(hour.night);
    hour.version++;
    if (scene.fog) scene.fog.color.set(hour.look.fog);
  });
  return null;
}

/** Half-width of the shadowed square around the camera's target, in world units. */
export const SHADOW_MAX_EXTENT = 220;

/** Warm key light and cool fill (art-direction section 10). The shadow box follows what the camera looks at. */
export function Lighting({ follow }: { follow?: { x: number; z: number } }) {
  const light = useRef<DirectionalLight>(null);
  const hemi = useRef<HemisphereLight>(null);
  const rim = useRef<DirectionalLight>(null);
  const seen = useRef(-1);
  const controls = useThree((s) => s.controls) as { target: { x: number; z: number } } | null;
  const camera = useThree((s) => s.camera);
  const quality = useWorldStore((s) => s.quality);
  const settings = QUALITY_SETTINGS[quality];

  useFrame(() => {
    const l = light.current;
    if (!l) return;
    if (seen.current !== hour.version) {
      seen.current = hour.version;
      const look = hour.look;
      l.color.set(look.sun);
      l.intensity = look.sunIntensity;
      hemi.current?.color.set(look.hemiSky);
      hemi.current?.groundColor.set(look.hemiGround);
      if (hemi.current) hemi.current.intensity = look.hemiIntensity;
    }
    const tx = follow?.x ?? controls?.target.x ?? 0;
    const tz = follow?.z ?? controls?.target.z ?? 0;
    const distance = Math.hypot(camera.position.x - tx, camera.position.y, camera.position.z - tz);
    // Shadows cover only the focused area (about what fits on screen), so they stay crisp and soft instead of one blurry town-wide map.
    const extent = follow ? LOOKDEV.light.shadow.walkExtent : Math.min(SHADOW_MAX_EXTENT, Math.max(40, distance * 0.45));
    // The default direction (0.5, 0.9, 0.35) is what the light always used; the cycle swings it with the clock.
    l.position.set(tx + hour.sun[0] * extent * 1.1, hour.sun[1] * extent * 1.1, tz + hour.sun[2] * extent * 1.1);
    l.target.position.set(tx, 0, tz);
    l.target.updateMatrixWorld();
    const r = rim.current;
    if (r) {
      // Cool rim from the side opposite the key, low, so edges facing away from the sun still read.
      const R = LOOKDEV.light.rim;
      r.position.set(tx - hour.sun[0] * R.distance, R.height, tz - hour.sun[2] * R.distance);
      r.target.position.set(tx, 0, tz);
      r.target.updateMatrixWorld();
      r.intensity = R.day + (R.night - R.day) * hour.night;
    }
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
      <hemisphereLight ref={hemi} args={[PALETTE.skyDay.top, LOOKDEV.light.bounceDay, LOOKDEV.light.hemiIntensity.day]} />
      <directionalLight ref={rim} color={LOOKDEV.light.rim.color} intensity={LOOKDEV.light.rim.day} />
      {/* Keyed by tier: a different shadow-map size needs a fresh light. */}
      <directionalLight
        key={`${quality}`}
        ref={light}
        color={PALETTE.sun}
        intensity={LOOKDEV.light.sunIntensity.day}
        castShadow={settings.shadows}
        shadow-mapSize={[settings.shadowMapSize, settings.shadowMapSize]}
        shadow-radius={LOOKDEV.light.shadow.radius}
        shadow-bias={follow ? LOOKDEV.light.shadow.biasWalk : LOOKDEV.light.shadow.biasOrbit}
        shadow-normalBias={follow ? LOOKDEV.light.shadow.normalBiasWalk : LOOKDEV.light.shadow.normalBiasOrbit}
      />
    </>
  );
}

/** A gradient sky that follows the camera, so it can never be flown out of. */
export function SkyDome({ radius }: { radius: number }) {
  const group = useRef<Group>(null);
  const camera = useThree((s) => s.camera);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { top: { value: new Color(PALETTE.skyDay.top) }, horizon: { value: new Color(PALETTE.skyDay.horizon) } },
        vertexShader: "varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader:
          "uniform vec3 top; uniform vec3 horizon; varying vec3 vDir; void main() { float t = clamp(vDir.y * 1.8, 0.0, 1.0); gl_FragColor = vec4(mix(horizon, top, pow(t, 0.75)), 1.0);\n#include <colorspace_fragment>\n}",
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  const seen = useRef(-1);
  useFrame(() => {
    group.current?.position.copy(camera.position);
    if (seen.current === hour.version) return;
    seen.current = hour.version;
    material.uniforms.top.value.set(hour.look.skyTop);
    material.uniforms.horizon.value.set(hour.look.skyHorizon);
  });
  return (
    <group ref={group}>
      <mesh renderOrder={-1000} frustumCulled={false} material={material}>
        <sphereGeometry args={[radius, 24, 12]} />
      </mesh>
    </group>
  );
}

const GOVERNOR_WINDOW_SECONDS = 3;
const GOVERNOR_WARMUP_SECONDS = 4;

/**
 * Lowers the quality tier when the frame rate stays under the floor. It waits out the first seconds
 * (loading and shader compiles are slow, and say nothing about steady speed), ignores frames from
 * a hidden tab, and does nothing once the user has picked a tier.
 */
export function QualityGovernor() {
  const acc = useRef({ time: 0, frames: 0, elapsed: 0, state: { strikes: 0 } as GovernorState });
  useFrame((_, delta) => {
    if (delta > 1) return; // a hidden tab or a debugger pause, not slow rendering
    const a = acc.current;
    a.elapsed += delta;
    if (a.elapsed < GOVERNOR_WARMUP_SECONDS) return;
    a.time += delta;
    a.frames++;
    if (a.time < GOVERNOR_WINDOW_SECONDS) return;
    const fps = a.frames / a.time;
    a.time = 0;
    a.frames = 0;
    const store = useWorldStore.getState();
    if (store.qualityLocked) return;
    const verdict = judgeWindow(store.quality, fps, a.state);
    a.state = verdict.state;
    if (verdict.quality !== store.quality) store.setQuality(verdict.quality, false);
  });
  return null;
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

function setAutoReset(info: { autoReset: boolean }, value: boolean) {
  info.autoReset = value;
}

/** Exposes draw calls and triangles on window for ?debug=1 (used to verify instancing). */
export function RenderStats() {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target: { x: number; y: number; z: number } } | null;
  // With post-processing a frame is several render passes, and three resets its counters per pass: count the whole frame instead.
  useEffect(() => {
    setAutoReset(gl.info, false);
    return () => setAutoReset(gl.info, true);
  }, [gl]);
  useFrame(() => gl.info.reset(), -1000);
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
        lifeMs: lifeStats.avg,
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
      rigState.flying = tween.current !== null;
    };
    const cancel = () => {
      tween.current = null;
      rigState.flying = false;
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
      rigState.flying = false;
    };
  }, [controls, camera, store, plan, layout]);

  useFrame((_, delta) => {
    const t = tween.current;
    if (!t || !controls) return;
    t.progress = Math.min(1, t.progress + (useWorldStore.getState().reducedMotion ? 1 : Math.min(delta, 0.1) / TWEEN_SECONDS)); // a long frame must not skip the animation
    const pose = constrain(sampleOrbit(t.from, t.to, t.progress), plan);
    const [x, y, z] = orbitToPosition(pose);
    camera.position.set(x, y, z);
    controls.target.set(pose.target[0], pose.target[1], pose.target[2]);
    controls.update();
    if (t.progress >= 1) {
      tween.current = null;
      rigState.flying = false;
    }
  });

  return null;
}
