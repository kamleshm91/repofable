"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, InstancedMesh, MeshToonMaterial, Object3D } from "three";
import { useWorldStore } from "@/store/world";
import type { LayoutModel, LotLayout } from "@/types";
import { appearanceOf } from "./appearance";
import { useKit } from "./kit";
import { toonGradient } from "./materials";
import { PUFFS_PER_CHIMNEY, animalPose, cloudX, planAnimals, planClouds, planSmoke, puff } from "./life";
import { piecesForLot } from "./pieces";
import { QUALITY_SETTINGS } from "./quality";
import type { TownEntry } from "./townIndex";

/** CPU time the small animations took in the last frame, in ms. Read by ?debug=1 stats to check the 2 ms budget. */
export const lifeStats = { ms: 0, avg: 0 };

const FALLBACK = { kind: "file", language: null, ext: "" } as const;

/**
 * Animals walking the streets, chimney smoke and drifting clouds: three InstancedMeshes whose matrices are
 * rewritten every frame from pure functions of time (life.ts). Counts come from the quality tier.
 */
export function LifeLayer({
  layout,
  entries,
  smokeSources,
  skipAnimals = false,
  skipClouds = false,
}: {
  layout: LayoutModel;
  entries: Map<string, TownEntry>;
  /** Chimney tops to smoke from, replacing the ones taken from the old kit's pieces (walk mode, whose buildings are GLBs). */
  smokeSources?: ReadonlyArray<{ id: string; x: number; y: number; z: number }>;
  /** The walk scene draws its own creatures from GLB. */
  skipAnimals?: boolean;
  /** The walk scene has its own sky clouds, drawn past the fog. */
  skipClouds?: boolean;
}) {
  const kit = useKit();
  const quality = useWorldStore((s) => QUALITY_SETTINGS[s.quality]);
  const reduced = useWorldStore((s) => s.reducedMotion);
  // Reduced motion: no animals, smoke or clouds at all, rather than frozen ones.
  const tier = reduced ? { ...quality, animals: 0, smoke: 0, clouds: 0 } : { ...quality, ...(skipAnimals ? { animals: 0 } : {}), ...(skipClouds ? { clouds: 0 } : {}) };
  const animalsRef = useRef<InstancedMesh>(null);
  const smokeRef = useRef<InstancedMesh>(null);
  const cloudsRef = useRef<InstancedMesh>(null);

  const animals = useMemo(() => planAnimals(layout, tier.animals), [layout, tier.animals]);
  const clouds = useMemo(() => planClouds(layout.bounds, tier.clouds), [layout.bounds, tier.clouds]);
  const smoke = useMemo(() => {
    if (tier.smoke <= 0) return [];
    if (smokeSources) return planSmoke(smokeSources, tier.smoke);
    const chimneys: Array<{ id: string; x: number; y: number; z: number }> = [];
    layout.lots.forEach((lot: LotLayout, i: number) => {
      for (const p of piecesForLot(lot, i, appearanceOf(entries.get(lot.fileId) ?? FALLBACK, lot))) {
        if (p.piece === "chimney") chimneys.push({ id: lot.fileId, x: p.position[0], y: p.position[1] + p.scale[1], z: p.position[2] });
      }
    });
    return planSmoke(chimneys, tier.smoke);
  }, [layout.lots, entries, tier.smoke, smokeSources]);

  const materials = useMemo(
    () => ({
      animal: new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() }),
      cloud: new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient(), color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 0.35 }),
      // Self-lit white: shaded smoke read as brown specks against the sky (style brief defect 8).
      smoke: new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient(), color: "#ffffff", emissive: "#fff4ea", emissiveIntensity: 0.75 }),
    }),
    [],
  );
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);

  // Colors never change, so they are written once.
  useLayoutEffect(() => {
    const c = new Color();
    const mesh = animalsRef.current;
    if (mesh) {
      animals.forEach((a, i) => mesh.setColorAt(i, c.set(a.color)));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    const cm = cloudsRef.current;
    if (cm) {
      for (let i = 0; i < clouds.length; i++) cm.setColorAt(i, c.set("#ffffff"));
      if (cm.instanceColor) cm.instanceColor.needsUpdate = true;
    }
    const sm = smokeRef.current;
    if (sm) {
      for (let i = 0; i < smoke.length * PUFFS_PER_CHIMNEY; i++) sm.setColorAt(i, c.set("#ffffff"));
      if (sm.instanceColor) sm.instanceColor.needsUpdate = true;
    }
  }, [animals, clouds, smoke]);

  const dummy = useMemo(() => new Object3D(), []);
  useFrame(({ clock }) => {
    const start = performance.now();
    const t = clock.elapsedTime;
    const am = animalsRef.current;
    if (am) {
      animals.forEach((a, i) => {
        const pose = animalPose(a, t);
        dummy.position.set(pose.x, 0, pose.z);
        dummy.rotation.set(0, pose.heading, 0);
        // A little hop in time with the walk.
        dummy.position.y = Math.abs(Math.sin(t * a.speed * 5 + i)) * 0.12;
        dummy.scale.setScalar(a.scale);
        dummy.updateMatrix();
        am.setMatrixAt(i, dummy.matrix);
      });
      am.instanceMatrix.needsUpdate = true;
    }
    const sm = smokeRef.current;
    if (sm) {
      let n = 0;
      for (const source of smoke) {
        for (let k = 0; k < PUFFS_PER_CHIMNEY; k++) {
          const p = puff(source, k, t);
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(Math.max(0.0001, p.scale * 1.5));
          dummy.updateMatrix();
          sm.setMatrixAt(n++, dummy.matrix);
        }
      }
      sm.instanceMatrix.needsUpdate = true;
    }
    const cm = cloudsRef.current;
    if (cm) {
      clouds.forEach((c, i) => {
        dummy.position.set(cloudX(c, t, layout.bounds), c.y, c.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(c.scale, c.scale * 0.6, c.scale * 0.8);
        dummy.updateMatrix();
        cm.setMatrixAt(i, dummy.matrix);
      });
      cm.instanceMatrix.needsUpdate = true;
    }
    const ms = performance.now() - start;
    lifeStats.ms = ms;
    lifeStats.avg = lifeStats.avg * 0.95 + ms * 0.05;
  });

  return (
    <group>
      {animals.length > 0 && <instancedMesh key={animals.length} ref={animalsRef} args={[kit.animal, materials.animal, animals.length]} castShadow frustumCulled={false} raycast={() => null} />}
      {smoke.length > 0 && <instancedMesh key={smoke.length} ref={smokeRef} args={[kit.cloud, materials.smoke, smoke.length * PUFFS_PER_CHIMNEY]} frustumCulled={false} raycast={() => null} />}
      {clouds.length > 0 && <instancedMesh key={clouds.length} ref={cloudsRef} args={[kit.cloud, materials.cloud, clouds.length]} frustumCulled={false} raycast={() => null} />}
    </group>
  );
}
