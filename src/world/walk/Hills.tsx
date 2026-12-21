"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { BufferAttribute, Color, ConeGeometry, type InstancedMesh, PlaneGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash32, mulberry32 } from "@/lib/layout/random";
import type { IslandPlan } from "../island";
import { toonGradient } from "../materials";
import { fillForest, type TreeItem } from "./sceneUtils";
import { MOAT, islandDistance, noise2, terrainHeight } from "./terrain";

const SEGMENTS = 200;
const TREES = 1600;

/** Mesh height: everything within the moat is sunk out of sight, the island itself is drawn by the ground component. */
function meshHeight(seed: number, plan: IslandPlan, x: number, z: number): number {
  return islandDistance(plan, x, z) < MOAT ? -8 : terrainHeight(seed, plan, x, z);
}

/** The ring of rolling hills at the horizon, with a forest of stylized pines. One mesh and one instanced mesh, built once per town. */
export function Hills({ plan, seed }: { plan: IslandPlan; seed: number }) {
  const half = Math.max(plan.width, plan.depth) / 2 + MOAT + 900;

  const geometry = useMemo(() => {
    const g = new PlaneGeometry(half * 2, half * 2, SEGMENTS, SEGMENTS);
    g.rotateX(-Math.PI / 2);
    const pos = g.getAttribute("position");
    const colors = new Float32Array(pos.count * 3);
    const sand = new Color("#E9D9A8");
    const lo = new Color("#7FD639");
    const hi = new Color("#4E9E3A");
    const rock = new Color("#8E9A7A");
    const c = new Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = meshHeight(seed, plan, x, z);
      pos.setY(i, h);
      const n = noise2(seed + 7, x / 40, z / 40);
      if (h < 1.2) c.copy(sand);
      else c.copy(lo).lerp(hi, Math.min(1, (h - 1) / 30 + n * 0.35));
      if (h > 55) c.lerp(rock, Math.min(1, (h - 55) / 40));
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, [plan, seed, half]);

  const forest = useMemo(() => {
    const cone = new ConeGeometry(1, 0.62, 7);
    cone.translate(0, 0.31, 0);
    const top = new ConeGeometry(0.72, 0.5, 7);
    top.translate(0, 0.68, 0);
    const geo = mergeGeometries([cone, top])!;
    cone.dispose();
    top.dispose();
    const rng = mulberry32(hash32(`forest:${seed}`));
    const items: TreeItem[] = [];
    const greens = ["#2F7D3A", "#3A8F3F", "#27693A", "#4A9A45"];
    for (let tries = 0; tries < TREES * 6 && items.length < TREES; tries++) {
      const x = (rng() * 2 - 1) * (half * 0.9);
      const z = (rng() * 2 - 1) * (half * 0.9);
      const d = islandDistance(plan, x, z);
      if (d < MOAT + 18 || d > MOAT + 760) continue;
      const h = terrainHeight(seed, plan, x, z);
      // Patchy forest: noise decides the clearings.
      if (h < 1.8 || noise2(seed + 3, x / 70, z / 70) < 0.5) continue;
      items.push({ x, y: h - 0.3, z, s: 5 + rng() * 5, r: rng() * 6.28, c: greens[Math.floor(rng() * greens.length)] });
    }
    return { geo, items };
  }, [plan, seed, half]);

  useLayoutEffect(
    () => () => {
      geometry.dispose();
      forest.geo.dispose();
    },
    [geometry, forest],
  );

  const forestRef = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    if (forestRef.current) fillForest(forestRef.current, forest.items);
  }, [forest]);

  return (
    <group>
      <mesh geometry={geometry} receiveShadow={false}>
        <meshToonMaterial vertexColors gradientMap={toonGradient()} />
      </mesh>
      <instancedMesh ref={forestRef} args={[forest.geo, undefined, forest.items.length]} frustumCulled={false}>
        <meshToonMaterial gradientMap={toonGradient()} />
      </instancedMesh>
    </group>
  );
}
