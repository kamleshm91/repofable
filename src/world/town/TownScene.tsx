"use client";

import { OrbitControls, PerspectiveCamera, Sky } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import { ACESFilmicToneMapping, DoubleSide, type DirectionalLight } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { gridMesh, rectPatch } from "@/lib/town/meshes";
import { planTown } from "@/lib/town/planTown";
import type { TownPlan } from "@/lib/town/types";
import { boxMesh, curbs, disc, mergeMeshes, ribbon, type MeshData } from "@/lib/village/meshes";
import { lampPosts, placeholderBuildings } from "@/lib/village/placeholder";
import type { RepoModel } from "@/types";
import { useGeometry } from "../village/VillageGround";
import { usePbr } from "../village/materials";

const SUN: [number, number, number] = [0.45, 0.6, -0.5]; // golden hour from the north-east, the town faces the sea
const LIFT = { sidewalk: 0.09, plaza: 0.1, lane: 0.115, ring: 0.12, arterial: 0.125, boulevard: 0.13, promenade: 0.135, path: 0.12, curb: 0.12 } as const;

const parseCam = (): number[] | null => {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("cam")?.split(",").map(Number);
  return v && v.length === 6 && v.every(Number.isFinite) ? v : null;
};

function Pbr({ set, tint, repeat }: { set: string; tint?: string; repeat?: boolean }) {
  const t = usePbr(set);
  void repeat;
  return <meshStandardMaterial {...t} color={tint ?? "#ffffff"} roughness={1} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />;
}

function Ground({ plan }: { plan: TownPlan }) {
  const { heightAt, coast, bounds } = plan;
  const landEnd = coast.promenadeZ + 8;
  const land = useGeometry(
    () =>
      gridMesh(heightAt, {
        minX: bounds.minX - 80, maxX: bounds.maxX + 80, minZ: bounds.minZ - 80, maxZ: landEnd, step: 4, tile: 6,
        color: (x, z) => {
          const v = 0.86 + 0.28 * (0.5 + 0.5 * Math.sin(x / 41 + Math.sin(z / 57) * 2) * Math.cos(z / 47));
          // the texture is straw-coloured: tint it green near the sea, leave it drier higher up the hill
          const dry = Math.min(1, Math.max(0, (landEnd - z) / 450));
          return [v * (0.62 + 0.3 * dry), v * (0.98 - 0.12 * dry), v * (0.5 + 0.1 * dry)];
        },
      }),
    [plan],
  );
  const sand = useGeometry(
    () =>
      gridMesh(heightAt, {
        minX: bounds.minX - 80, maxX: bounds.maxX + 80, minZ: landEnd, maxZ: bounds.maxZ, step: 3, tile: 6,
        color: (x, z, y) => {
          const wet = Math.min(1, Math.max(0, (0.5 - y) / 1.0)); // wet sand is darker
          const s = 0.94 - 0.2 * wet + 0.04 * Math.sin(x * 0.7) * Math.sin(z * 0.9);
          return [s, s * 0.88 - 0.02, s * 0.66];
        },
      }),
    [plan],
  );
  const water = useGeometry(
    () =>
      gridMesh(() => -0.12, {
        minX: bounds.minX - 600, maxX: bounds.maxX + 600, minZ: coast.promenadeZ, maxZ: bounds.maxZ + 900, step: 60, tile: 20,
        color: (x, z) => {
          const d = Math.min(1, Math.max(0, (z - coast.shoreZ(x)) / 60)); // turquoise shallows to deep blue
          return [0.12 - 0.08 * d, 0.62 - 0.32 * d, 0.7 - 0.2 * d];
        },
      }),
    [plan],
  );
  const grass = usePbr("grass");
  return (
    <group>
      <mesh geometry={land} receiveShadow>
        <meshStandardMaterial {...grass} vertexColors roughness={1} />
      </mesh>
      <mesh geometry={sand} receiveShadow>
        <meshStandardMaterial vertexColors roughness={1} />
      </mesh>
      <mesh geometry={water}>
        <meshStandardMaterial vertexColors roughness={0.12} metalness={0.1} transparent opacity={0.88} />
      </mesh>
    </group>
  );
}

function Roads({ plan }: { plan: TownPlan }) {
  const h = plan.heightAt;
  const cls = (...c: string[]) => plan.edges.filter((e) => c.includes(e.cls));
  const pts = (e: TownPlan["edges"][number]) => [e.pa, e.pb];
  const sidewalks = useGeometry(() => mergeMeshes(plan.edges.map((e) => ribbon(pts(e), e.width + 2 * e.sidewalk, { height: h, lift: LIFT.sidewalk, tile: 3 }))), [plan]);
  const mk = (list: TownPlan["edges"], lift: (e: TownPlan["edges"][number]) => number, tile: number): MeshData =>
    mergeMeshes(list.map((e) => ribbon(pts(e), e.width, { height: h, lift: lift(e), tile })));
  const cobble = useGeometry(() => mk(cls("boulevard", "ring", "arterial", "promenade"), (e) => LIFT[e.cls as "ring"], 4), [plan]);
  const lanes = useGeometry(() => mk(cls("lane"), () => LIFT.lane, 4), [plan]);
  const kerbs = useGeometry(() => mergeMeshes(plan.edges.map((e) => curbs(pts(e), e.width, { height: h, lift: LIFT.curb, tile: 2, raise: 0.12 }))), [plan]);
  // round the junctions: a disc of the widest carriageway that meets at the node
  const junctions = useGeometry(() => {
    const widest = new Map<string, { w: number; cls: string }>();
    for (const e of plan.edges) for (const n of [e.a, e.b]) if ((widest.get(n)?.w ?? 0) < e.width) widest.set(n, { w: e.width, cls: e.cls });
    return mergeMeshes(plan.nodes.map((n) => disc(n, (widest.get(n.id)?.w ?? 4) / 2, { height: h, lift: LIFT[(widest.get(n.id)?.cls ?? "lane") as "lane"] + 0.002, tile: 4 })));
  }, [plan]);
  const paths = useGeometry(() => mergeMeshes(plan.doorPaths.map((p) => ribbon([p.from, p.to], p.width, { height: h, lift: LIFT.path, tile: 2 }))), [plan]);
  const plaza = useGeometry(() => rectPatch(h, plan.plaza, LIFT.plaza, 3), [plan]);
  return (
    <group>
      <mesh geometry={sidewalks} receiveShadow><Pbr set="flagstone" /></mesh>
      <mesh geometry={plaza} receiveShadow><Pbr set="cobble_plaza" /></mesh>
      <mesh geometry={lanes} receiveShadow><Pbr set="gravel_lane" /></mesh>
      <mesh geometry={cobble} receiveShadow><Pbr set="cobble_main" /></mesh>
      <mesh geometry={junctions} receiveShadow><Pbr set="cobble_main" /></mesh>
      <mesh geometry={paths} receiveShadow><Pbr set="path" /></mesh>
      <mesh geometry={kerbs} receiveShadow><meshStandardMaterial color="#c9c1b0" roughness={0.9} /></mesh>
    </group>
  );
}

function Buildings({ plan }: { plan: TownPlan }) {
  const h = plan.heightAt;
  const houses = useGeometry(
    () =>
      placeholderBuildings(
        plan.buildings.map((b) => {
          // stand on the lowest corner so a house on a slope is buried on the high side, never floating
          const r = Math.hypot(b.w, b.l) / 2;
          const y = Math.min(h(b.x - r, b.z - r), h(b.x + r, b.z - r), h(b.x - r, b.z + r), h(b.x + r, b.z + r)) - 0.15;
          return { fileId: b.fileId, x: b.x, z: b.z, y, w: b.w, l: b.l, height: b.height + 0.15, storeys: b.storeys, cls: b.cls, rotationY: b.rotationY };
        }),
      ),
    [plan],
  );
  const lamps = useGeometry(() => lampPosts(plan.props.filter((p) => p.kind === "lamp"), h), [plan]);
  const signs = useGeometry(
    () => mergeMeshes(plan.props.filter((p) => p.kind === "signpost" || p.kind === "gate-arch").map((p) => boxMesh({ x: p.x, y: h(p.x, p.z) + (p.kind === "signpost" ? 1.2 : 1.6), z: p.z }, p.kind === "signpost" ? { x: 0.15, y: 2.4, z: 0.15 } : { x: 1.8, y: 3.2, z: 0.3 }, 0, 1))),
    [plan],
  );
  const pier = useGeometry(() => {
    const { pier: p } = plan.coast;
    return mergeMeshes([boxMesh({ x: p.x, y: 0.55, z: (p.z0 + p.z1) / 2 }, { x: 4, y: 0.2, z: p.z1 - p.z0 }, 0, 2)]);
  }, [plan]);
  const lighthouse = useGeometry(() => {
    const l = plan.coast.lighthouse;
    return mergeMeshes([boxMesh({ x: l.x, y: h(l.x, l.z) + 9, z: l.z }, { x: 4.5, y: 18, z: 4.5 }, 0, 3), boxMesh({ x: l.x, y: h(l.x, l.z) + 19, z: l.z }, { x: 3, y: 2.5, z: 3 }, 0, 3)]);
  }, [plan]);
  return (
    <group>
      <mesh geometry={houses} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={0.9} side={DoubleSide} /></mesh>
      <mesh geometry={lamps} castShadow><meshStandardMaterial vertexColors roughness={0.6} /></mesh>
      <mesh geometry={signs} castShadow><meshStandardMaterial color="#8a5a34" roughness={0.9} /></mesh>
      <mesh geometry={pier} castShadow receiveShadow><meshStandardMaterial color="#9a7448" roughness={0.9} /></mesh>
      <mesh geometry={lighthouse} castShadow><meshStandardMaterial color="#f3efe6" roughness={0.8} /></mesh>
    </group>
  );
}

function Rig({ plan }: { plan: TownPlan }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const sun = useRef<DirectionalLight>(null);
  const cam = useMemo(() => parseCam(), []);
  const pz = plan.coast.promenadeZ;
  const [x, y, z, tx, ty, tz] = cam ?? [0, 230, pz + 330, 0, 0, pz * 0.45];
  useFrame(() => {
    const l = sun.current;
    const t = controls.current?.target;
    if (!l || !t) return;
    l.target.position.copy(t);
    l.position.set(t.x + SUN[0] * 160, t.y + SUN[1] * 160, t.z + SUN[2] * 160);
    l.target.updateMatrixWorld();
  });
  return (
    <>
      <color attach="background" args={["#bcd6ea"]} />
      <fog attach="fog" args={["#cfe0ec", 400, 2600]} />
      <PerspectiveCamera makeDefault fov={55} near={0.3} far={6000} position={[x, y, z]} />
      <OrbitControls ref={controls} target={[tx, ty, tz]} maxPolarAngle={Math.PI * 0.495} minDistance={2} maxDistance={1800} />
      <hemisphereLight args={["#cfe6ff", "#8a7a5c", 0.9]} />
      <directionalLight ref={sun} castShadow intensity={2.8} color="#ffe2b8" shadow-mapSize={[4096, 4096]} shadow-bias={-0.0004} shadow-normalBias={0.05}>
        <orthographicCamera attach="shadow-camera" args={[-110, 110, 110, -110, 1, 500]} />
      </directionalLight>
      <Sky sunPosition={SUN} turbidity={3} rayleigh={1.4} />
    </>
  );
}

function Probe() {
  const { gl } = useThree();
  useFrame(() => {
    const w = window as unknown as { __town?: { stats?: unknown } };
    if (w.__town) w.__town.stats = { calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures };
  });
  return null;
}

export default function TownScene({ repo }: { repo: RepoModel }) {
  const plan = useMemo(() => planTown(repo), [repo]);
  useEffect(() => {
    (window as unknown as { __town?: unknown }).__town = { plan };
  }, [plan]);
  return (
    <Canvas shadows gl={{ antialias: true, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 0.9 }} dpr={[1, 1.5]}>
      <Suspense fallback={null}>
        <Rig plan={plan} />
        <Ground plan={plan} />
        <Roads plan={plan} />
        <Buildings plan={plan} />
        <Probe />
      </Suspense>
    </Canvas>
  );
}
