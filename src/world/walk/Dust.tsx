"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { InstancedMesh, MeshBasicMaterial, Object3D, SphereGeometry } from "three";

const MAX = 24;
const LIFE = 0.7;
/** Spawn queue written by the player (position of a footfall), read by the puff pool. */
export const dustQueue: Array<{ x: number; z: number; big: boolean }> = [];

/** Footstep dust: a small pool of soft puffs that rise, grow and fade. Deterministic (drift comes from the slot index). */
export function Dust() {
  const mesh = useRef<InstancedMesh>(null);
  const o = useMemo(() => new Object3D(), []);
  const geo = useMemo(() => new SphereGeometry(0.5, 8, 6), []);
  const mat = useMemo(() => new MeshBasicMaterial({ color: "#efe3c8", transparent: true, opacity: 0.32, depthWrite: false }), []);
  const puffs = useRef(Array.from({ length: MAX }, () => ({ age: LIFE, x: 0, z: 0, s: 1 })));
  const next = useRef(0);

  useFrame((_, dt) => {
    const m = mesh.current;
    if (!m) return;
    while (dustQueue.length) {
      const d = dustQueue.shift()!;
      const p = puffs.current[next.current++ % MAX];
      p.age = 0;
      p.x = d.x;
      p.z = d.z;
      p.s = d.big ? 1.6 : 1;
    }
    puffs.current.forEach((p, i) => {
      p.age += dt;
      const t = Math.min(1, p.age / LIFE);
      const alive = t < 1;
      const drift = ((i % 5) - 2) * 0.18;
      o.position.set(p.x + drift * t, 0.2 + t * 0.9, p.z - drift * t);
      const s = alive ? (0.3 + t * 0.9) * p.s : 0;
      o.scale.setScalar(s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={mesh} args={[geo, mat, MAX]} frustumCulled={false} />;
}
