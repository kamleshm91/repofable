"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferAttribute, BufferGeometry, Color, DoubleSide, type MeshStandardMaterial } from "three";
import { hash32 } from "@/lib/layout/random";
import { boxMesh, curbs, disc, mergeMeshes, planHeight, ribbon, type MeshData } from "@/lib/village/meshes";
import { groundHeight } from "@/lib/village/terrain";
import { terrainMesh } from "@/lib/village/meshes";
import type { VillagePlan, VillageStreet } from "@/types";
import { useEdgeFade, usePbr } from "./materials";

export function toGeometry(m: MeshData): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(m.positions), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(m.normals), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(m.uvs), 2));
  if (m.colors) g.setAttribute("color", new BufferAttribute(new Float32Array(m.colors), 3));
  g.setIndex(m.indices);
  g.computeBoundingSphere();
  return g;
}

/** Builds a geometry once per input and frees it when the input changes or the scene goes away. */
export function useGeometry(build: () => MeshData, deps: unknown[]): BufferGeometry {
  // The builders are inline closures over `plan`; the caller passes exactly what they read as `deps`.
  // eslint-disable-next-line react-hooks/use-memo, react-hooks/exhaustive-deps
  const g = useMemo(() => toGeometry(build()), deps);
  useEffect(() => () => g.dispose(), [g]);
  return g;
}

// Layer heights above the ground (meters). Steps of at least 2 cm between layers, plus a per-street wobble, so nothing is coplanar.
const LIFT = { verge: 0.04, sidewalk: 0.1, road: 0.13, rut: 0.14, curb: 0.13 };
const wobble = (id: string) => (hash32(id) % 8) * 0.003;

const byKind = (plan: VillagePlan, kinds: string[]): VillageStreet[] => plan.streets.filter((s) => kinds.includes(s.kind) && s.id !== "plaza#ring");

/** Samples the meadow texture twice, at two scales, so its repeat does not show as stripes from the air. */
function breakTiling(shader: { fragmentShader: string }) {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <map_fragment>",
    `#ifdef USE_MAP
       vec4 a = texture2D( map, vMapUv );
       vec4 b = texture2D( map, vMapUv * 0.173 + vec2(0.37, 0.11) );
       diffuseColor *= mix( a, b * 1.15, 0.45 );
     #endif`,
  );
}

export function Terrain({ plan }: { plan: VillagePlan }) {
  const grass = usePbr("grass");
  const geo = useGeometry(() => {
    const b = plan.terrain;
    const w = (b.nx - 1) * b.cell;
    const d = (b.nz - 1) * b.cell;
    const step = (w / 2.5) * (d / 2.5) <= 450_000 ? 2.5 : 5;
    return terrainMesh(plan, { step, minX: b.minX, minZ: b.minZ, maxX: b.minX + w, maxZ: b.minZ + d }, 5);
  }, [plan]);
  return (
    <mesh geometry={geo} receiveShadow>
      <meshStandardMaterial {...grass} vertexColors color="#90f078" roughness={1} onBeforeCompile={breakTiling as never} />
    </mesh>
  );
}

export function Roads({ plan }: { plan: VillagePlan }) {
  const cobble = usePbr("cobble_main");
  const plazaTex = usePbr("cobble_plaza");
  const gravel = usePbr("gravel_lane");
  const path = usePbr("path");
  const flag = usePbr("flagstone");
  const mud = usePbr("mud");
  const fade = useEdgeFade();
  const h = useMemo(() => planHeight(plan), [plan]);

  const mainStreets = useMemo(() => byKind(plan, ["main"]), [plan]);
  const laneStreets = useMemo(() => byKind(plan, ["lane"]), [plan]);
  const pathStreets = useMemo(() => byKind(plan, ["path"]), [plan]);

  const main = useGeometry(() => mergeMeshes([
    ...mainStreets.map((s) => ribbon(s.points, s.width, { height: h, lift: LIFT.road + wobble(s.id), tile: 3 })),
    ...plan.junctions.filter((j) => j.r >= 3.9).map((j) => disc(j, j.r, { height: h, lift: LIFT.road + 0.006, tile: 3 })),
  ]), [plan]);
  const lane = useGeometry(() => mergeMeshes([
    ...laneStreets.map((s) => ribbon(s.points, s.width, { height: h, lift: LIFT.road + wobble(s.id), tile: 3 })),
    ...plan.junctions.filter((j) => j.r < 3.9).map((j) => disc(j, j.r, { height: h, lift: LIFT.road + 0.006, tile: 3 })),
  ]), [plan]);
  const ruts = useGeometry(() => mergeMeshes(laneStreets.flatMap((s) => [-0.85, 0.85].map((o) => ribbon(s.points, 0.38, { height: h, lift: LIFT.rut + wobble(s.id), tile: 2, offset: o })))), [plan]);
  const paths = useGeometry(() => mergeMeshes(pathStreets.map((s) => ribbon(s.points, s.width, { height: h, lift: LIFT.road - 0.01 + wobble(s.id), tile: 2 }))), [plan]);
  const sidewalks = useGeometry(() => mergeMeshes(mainStreets.map((s) => ribbon(s.points, s.width + 2 * s.sidewalk, { height: h, lift: LIFT.sidewalk + wobble(s.id), tile: 2.5 }))), [plan]);
  const curb = useGeometry(() => mergeMeshes(mainStreets.map((s) => curbs(s.points, s.width, { height: h, lift: LIFT.curb, tile: 1, raise: 0.1 }))), [plan]);
  // Edge blend: a wider ribbon of mud that fades out into the meadow, 1.6 m beyond the paving on each side.
  const verge = useGeometry(() => mergeMeshes([...mainStreets, ...laneStreets].map((s) => {
    const paved = s.width + 2 * s.sidewalk;
    const w = paved + 3.4;
    return ribbon(s.points, w, { height: h, lift: LIFT.verge + wobble(s.id) * 0.5, tile: 3, tileU: w });
  })), [plan]);
  const plaza = useGeometry(() => mergeMeshes([disc(plan.plaza, plan.plaza.radius, { height: h, lift: LIFT.road - 0.02, tile: 3, segments: 64 })]), [plan]);
  const plazaRing = useGeometry(() => mergeMeshes([disc(plan.plaza, 6.2, { height: h, lift: LIFT.road - 0.005, tile: 2.5, segments: 48 })]), [plan]);
  const plazaEdge = useGeometry(() => mergeMeshes([disc(plan.plaza, plan.plaza.radius + 1.1, { height: h, lift: LIFT.sidewalk - 0.03, tile: 2.5, segments: 64 })]), [plan]);

  const poly = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 } as const;
  return (
    <group>
      <mesh geometry={verge} receiveShadow renderOrder={1}>
        <meshStandardMaterial {...mud} alphaMap={fade} transparent depthWrite={false} color="#b49c78" roughness={1} polygonOffset polygonOffsetFactor={-0.5} polygonOffsetUnits={-1} />
      </mesh>
      <mesh geometry={plazaEdge} receiveShadow><meshStandardMaterial {...flag} {...poly} /></mesh>
      <mesh geometry={plaza} receiveShadow><meshStandardMaterial {...plazaTex} {...poly} /></mesh>
      <mesh geometry={plazaRing} receiveShadow><meshStandardMaterial {...flag} {...poly} /></mesh>
      <mesh geometry={sidewalks} receiveShadow><meshStandardMaterial {...flag} {...poly} /></mesh>
      <mesh geometry={main} receiveShadow><meshStandardMaterial {...cobble} {...poly} /></mesh>
      <mesh geometry={lane} receiveShadow><meshStandardMaterial {...gravel} color="#d9c9a6" {...poly} /></mesh>
      <mesh geometry={paths} receiveShadow><meshStandardMaterial {...path} color="#c9b08a" {...poly} /></mesh>
      <mesh geometry={ruts} receiveShadow><meshStandardMaterial {...mud} color="#8a7458" {...poly} polygonOffsetFactor={-2} transparent opacity={0.8} /></mesh>
      <mesh geometry={curb} castShadow receiveShadow><meshStandardMaterial {...flag} color="#d8d2c6" side={DoubleSide} /></mesh>
    </group>
  );
}

/** The river: a surface at the water level with a slow ripple in the normals, over a muddy bed that the terrain carves. */
export function River({ plan }: { plan: VillagePlan }) {
  const geo = useGeometry(() => ribbon(plan.river.center, (plan.river.halfWidth + 4) * 2, { height: () => 0, flatY: plan.river.level, lift: 0, tile: 8, step: 4 }), [plan]);
  const shaderRef = useRef<{ uniforms: Record<string, { value: number }> } | null>(null);
  const onCompile = useMemo(() => (shader: { uniforms: Record<string, { value: number }>; vertexShader: string; fragmentShader: string }) => {
    shader.uniforms.uTime = { value: 0 };
    shader.vertexShader = `varying vec2 vRiver;\n` + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vRiver = (modelMatrix * vec4(position, 1.0)).xz;");
    shader.fragmentShader = `uniform float uTime;\nvarying vec2 vRiver;\n` + shader.fragmentShader.replace(
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
       vec2 q = vRiver * 0.35;
       float t = uTime * 0.6;
       normal = normalize(normal + 0.09 * vec3(sin(q.x * 3.1 + t) + sin(q.y * 2.3 - t * 1.3), 0.0, cos(q.y * 3.7 + t * 0.8) + sin(q.x * 1.9 + q.y * 1.1 + t)));`,
    );
    shaderRef.current = shader;
  }, []);
  useFrame((state) => {
    if (shaderRef.current) shaderRef.current.uniforms.uTime.value = state.clock.elapsedTime;
  });
  void groundHeight;
  return (
    <mesh geometry={geo} receiveShadow renderOrder={2}>
      <meshStandardMaterial color="#3d7f94" roughness={0.08} metalness={0} transparent opacity={0.82} onBeforeCompile={onCompile as never} />
    </mesh>
  );
}

/** Stone bridges over the river (deck with sidewalks, parapets, abutments down to the bed) and stepping-stone fords. All uv are in meters. */
export function Crossings({ plan }: { plan: VillagePlan }) {
  const flag = usePbr("flagstone");
  const h = useMemo(() => planHeight(plan), [plan]);
  const geo = useGeometry(() => {
    const parts: MeshData[] = [];
    for (const s of plan.streets) {
      if (s.kind !== "bridge" && s.kind !== "ford") continue;
      const [a, b] = [s.points[0], s.points[s.points.length - 1]];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const cx = (a.x + b.x) / 2;
      const cz = (a.z + b.z) / 2;
      const rot = -Math.atan2(b.z - a.z, b.x - a.x); // box length axis is local x
      const bed = plan.river.level - 0.9;
      if (s.kind === "bridge") {
        const wide = s.width + 2 * s.sidewalk + 0.6;
        const top = Math.max(h(a.x, a.z), h(b.x, b.z)) + 0.13;
        parts.push(boxMesh({ x: cx, y: top - 0.3, z: cz }, { x: len, y: 0.6, z: wide }, rot, 2.5)); // deck
        for (const side of [-1, 1]) {
          const off = side * (wide / 2 - 0.2);
          parts.push(boxMesh({ x: cx, y: top + 0.45, z: cz + off }, { x: len, y: 0.9, z: 0.4 }, rot, 2.5)); // parapet
          parts.push(boxMesh({ x: cx, y: top + 0.95, z: cz + off }, { x: len, y: 0.12, z: 0.55 }, rot, 2.5)); // coping
        }
        // abutments and a mid pier, from the deck down to the bed
        const piers = len > 14 ? [-len / 2 + 1.5, 0, len / 2 - 1.5] : [-len / 2 + 1.5, len / 2 - 1.5];
        for (const t of piers) parts.push(boxMesh({ x: cx + t, y: (top - 0.6 + bed) / 2, z: cz }, { x: 1.4, y: top - 0.6 - bed, z: wide - 0.4 }, rot, 2.5));
      } else {
        const n = Math.floor(len / 1.1);
        for (let i = 0; i <= n; i++) {
          const j = hash32(`${s.id}${i}`);
          parts.push(boxMesh({ x: a.x + ((b.x - a.x) * i) / n, y: plan.river.level - 0.35 + 0.12, z: a.z + ((b.z - a.z) * i) / n + ((j % 5) - 2) * 0.2 }, { x: 0.9, y: 0.8, z: 0.75 }, (j % 7) * 0.4, 1.5));
        }
      }
    }
    return mergeMeshes(parts);
  }, [plan]);
  return (
    <mesh geometry={geo} castShadow receiveShadow>
      <meshStandardMaterial {...flag} color="#cfc8bb" />
    </mesh>
  );
}

/** Small things that make a street read as used: gutters, drain grates and puddles in the lane ruts. */
export function StreetDetails({ plan }: { plan: VillagePlan }) {
  const flag = usePbr("flagstone");
  const h = useMemo(() => planHeight(plan), [plan]);
  const gutters = useGeometry(() => mergeMeshes(plan.streets.filter((s) => s.kind === "main" && s.id !== "plaza#ring").flatMap((s) => [-1, 1].map((side) => ribbon(s.points, 0.3, { height: h, lift: LIFT.road + 0.012, tile: 1, offset: side * (s.width / 2 - 0.15) })))), [plan]);
  const grates = useGeometry(() => {
    const parts: MeshData[] = [];
    for (const s of plan.streets) {
      if (s.kind !== "main" || s.id === "plaza#ring") continue;
      const [a, b] = [s.points[0], s.points[s.points.length - 1]];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 10) continue;
      const rot = -Math.atan2(b.z - a.z, b.x - a.x);
      const ux = (b.x - a.x) / len;
      const uz = (b.z - a.z) / len;
      for (let d = 11; d < len - 4; d += 24) {
        const side = hash32(`${s.id}${d}`) % 2 === 0 ? 1 : -1;
        const off = side * (s.width / 2 - 0.3);
        const x = a.x + ux * d - uz * off;
        const z = a.z + uz * d + ux * off;
        parts.push(boxMesh({ x, y: h(x, z) + LIFT.road + 0.02, z }, { x: 0.7, y: 0.03, z: 0.45 }, rot, 0.5));
      }
    }
    return mergeMeshes(parts);
  }, [plan]);
  const puddles = useGeometry(() => {
    const parts: MeshData[] = [];
    for (const s of plan.streets) {
      if (s.kind !== "lane") continue;
      const [a, b] = [s.points[0], s.points[s.points.length - 1]];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const ux = (b.x - a.x) / (len || 1);
      const uz = (b.z - a.z) / (len || 1);
      for (let d = 14; d < len - 6; d += 31) {
        const j = hash32(`${s.id}p${d}`);
        const off = ((j % 3) - 1) * 0.85;
        const x = a.x + ux * d - uz * off;
        const z = a.z + uz * d + ux * off;
        parts.push(disc({ x, z }, 0.55 + (j % 7) * 0.12, { height: h, lift: LIFT.rut + 0.012, tile: 2, segments: 14 }));
      }
    }
    return mergeMeshes(parts);
  }, [plan]);
  return (
    <group>
      <mesh geometry={gutters} receiveShadow><meshStandardMaterial {...flag} color="#b8b1a2" polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} /></mesh>
      <mesh geometry={grates}><meshStandardMaterial color="#202224" metalness={0.6} roughness={0.5} /></mesh>
      <mesh geometry={puddles} renderOrder={3}><meshStandardMaterial color="#26323a" roughness={0.02} metalness={0.1} transparent opacity={0.75} polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} /></mesh>
    </group>
  );
}

export function Hex(c: string): Color {
  return new Color(c);
}
export type { MeshStandardMaterial };
