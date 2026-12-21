"use client";

import { OrbitControls, PerspectiveCamera, Sky } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import { ACESFilmicToneMapping, DoubleSide, type DirectionalLight } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { lampPosts, placeholderBuildings } from "@/lib/village/placeholder";
import { planHeight } from "@/lib/village/meshes";
import { planVillage } from "@/lib/village/planVillage";
import type { RepoModel, VillagePlan } from "@/types";
import { Crossings, River, Roads, StreetDetails, Terrain, useGeometry } from "./VillageGround";

const SUN: [number, number, number] = [0.5, 0.75, 0.35];

/** ?cam=x,y,z,tx,ty,tz places the camera for a fixed screenshot spot. */
function parseCam(): number[] | null {
  if (typeof window === "undefined") return null;
  const raw = new URLSearchParams(window.location.search).get("cam");
  const v = raw?.split(",").map(Number);
  return v && v.length === 6 && v.every(Number.isFinite) ? v : null;
}

function Placeholders({ plan }: { plan: VillagePlan }) {
  const h = useMemo(() => planHeight(plan), [plan]);
  const houses = useGeometry(() => placeholderBuildings(plan.buildings), [plan]);
  const lamps = useGeometry(() => lampPosts(plan.props.filter((p) => p.kind === "lamp"), h), [plan]);
  return (
    <group>
      <mesh geometry={houses} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.9} side={DoubleSide} />
      </mesh>
      <mesh geometry={lamps} castShadow>
        <meshStandardMaterial vertexColors roughness={0.6} />
      </mesh>
    </group>
  );
}

function Fountain({ plan }: { plan: VillagePlan }) {
  const y = useMemo(() => planHeight(plan)(plan.plaza.x, plan.plaza.z) + 0.1, [plan]);
  return (
    <group position={[plan.plaza.x, y, plan.plaza.z]}>
      <mesh position={[0, 0.35, 0]} castShadow receiveShadow><cylinderGeometry args={[3, 3.2, 0.7, 40]} /><meshStandardMaterial color="#b9b2a4" roughness={0.9} /></mesh>
      <mesh position={[0, 0.66, 0]}><cylinderGeometry args={[2.7, 2.7, 0.06, 40]} /><meshStandardMaterial color="#3d7f94" roughness={0.05} transparent opacity={0.85} /></mesh>
      <mesh position={[0, 1.2, 0]} castShadow><cylinderGeometry args={[0.35, 0.5, 1.2, 16]} /><meshStandardMaterial color="#c8c0b0" roughness={0.9} /></mesh>
      <mesh position={[0, 1.95, 0]} castShadow><cylinderGeometry args={[1.2, 0.6, 0.3, 24]} /><meshStandardMaterial color="#c8c0b0" roughness={0.9} /></mesh>
    </group>
  );
}

function Rig({ plan }: { plan: VillagePlan }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const sun = useRef<DirectionalLight>(null);
  const cam = useMemo(() => parseCam(), []);
  const r = plan.plaza.radius;
  const [x, y, z, tx, ty, tz] = cam ?? [r * 2.2, r * 2.4, r * 3.2, 0, 0, 0];
  // soft shadows near the camera target only
  useFrame(() => {
    const l = sun.current;
    const t = controls.current?.target;
    if (!l || !t) return;
    l.target.position.copy(t);
    l.position.set(t.x + SUN[0] * 120, t.y + SUN[1] * 120, t.z + SUN[2] * 120);
    l.target.updateMatrixWorld();
  });
  return (
    <>
      <color attach="background" args={["#bcd6ea"]} />
      <fog attach="fog" args={["#cfe0ec", 260, 1400]} />
      <PerspectiveCamera makeDefault fov={55} near={0.3} far={3000} position={[x, y, z]} />
      <OrbitControls ref={controls} target={[tx, ty, tz]} maxPolarAngle={Math.PI * 0.495} minDistance={2} maxDistance={900} />
      <hemisphereLight args={["#cfe6ff", "#7a6c58", 0.9]} />
      <directionalLight ref={sun} castShadow intensity={2.6} color="#fff0d8" shadow-mapSize={[4096, 4096]} shadow-bias={-0.0004} shadow-normalBias={0.05}>
        <orthographicCamera attach="shadow-camera" args={[-80, 80, 80, -80, 1, 400]} />
      </directionalLight>
      <Sky sunPosition={SUN} turbidity={4} rayleigh={1.2} />
    </>
  );
}

export default function VillageScene({ repo }: { repo: RepoModel }) {
  const plan = useMemo(() => planVillage(repo), [repo]);
  useEffect(() => {
    (window as unknown as { __village?: unknown }).__village = { plan };
  }, [plan]);
  return (
    <Canvas shadows gl={{ antialias: true, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 0.9 }} dpr={[1, 1.5]}>
      <Suspense fallback={null}>
        <Rig plan={plan} />
        <Terrain plan={plan} />
        <Roads plan={plan} />
        <River plan={plan} />
        <Crossings plan={plan} />
        <StreetDetails plan={plan} />
        <Fountain plan={plan} />
        <Placeholders plan={plan} />
        <Probe />
      </Suspense>
    </Canvas>
  );
}

/** Frame statistics for the debug hook window.__village.stats. */
function Probe() {
  const { gl } = useThree();
  useFrame(() => {
    const w = window as unknown as { __village?: { stats?: unknown } };
    if (w.__village) w.__village.stats = { calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures };
  });
  return null;
}
