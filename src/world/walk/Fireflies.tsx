"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { InstancedMesh, Matrix4, Quaternion, Vector3 } from "three";
import { hash32 } from "@/lib/layout/random";
import { hour } from "../daynight";
import { walkState } from "./state";

const COUNT = 70;
/** Side of the repeating square the lights live in; the courier is always near its middle, so they seem to fill the whole town. */
const CELL = 110;

/** Position of firefly `i` at time `t`: a fixed home in the repeating cell, drifting in small loops. Pure, so it is testable and deterministic. */
export function fireflyBase(i: number): { x: number; z: number; y: number; phase: number } {
  const h = (k: string) => (hash32(`firefly:${i}:${k}`) % 10_000) / 10_000;
  return { x: h("x") * CELL, z: h("z") * CELL, y: 0.8 + h("y") * 4, phase: h("p") * Math.PI * 2 };
}

/** 0 in daylight and golden hour; ramps up only once the sky is really dusk or night. Pure so the audit can prove "no fireflies by day". */
export function fireflyStrength(night: number): number {
  return Math.min(1, Math.max(0, (night - 0.55) / 0.45));
}

/** Soft yellow-green lights drifting near the ground after dark. They fade in with the hour and cost nothing by day. */
export function Fireflies() {
  const mesh = useRef<InstancedMesh>(null);
  const bases = useMemo(() => Array.from({ length: COUNT }, (_, i) => fireflyBase(i)), []);
  const tmp = useMemo(() => ({ m: new Matrix4(), q: new Quaternion(), p: new Vector3(), s: new Vector3() }), []);
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const night = fireflyStrength(hour.night);
    m.visible = night > 0.01;
    if (!m.visible) return;
    const t = clock.elapsedTime;
    bases.forEach((b, i) => {
      // Wrap each light's home into the square around the courier.
      const x = walkState.x + ((((b.x - walkState.x + CELL / 2) % CELL) + CELL) % CELL) - CELL / 2 + Math.sin(t * 0.7 + b.phase) * 2.5;
      const z = walkState.z + ((((b.z - walkState.z + CELL / 2) % CELL) + CELL) % CELL) - CELL / 2 + Math.cos(t * 0.6 + b.phase) * 2.5;
      const blink = 0.5 + 0.5 * Math.sin(t * 2.2 + b.phase * 3);
      tmp.m.compose(tmp.p.set(x, b.y + Math.sin(t + b.phase) * 0.6, z), tmp.q, tmp.s.setScalar(0.22 * night * (0.4 + 0.6 * blink)));
      m.setMatrixAt(i, tmp.m);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, COUNT]} frustumCulled={false} raycast={() => null} visible={false}>
      <sphereGeometry args={[1, 6, 4]} />
      <meshBasicMaterial color="#e6ff7a" toneMapped={false} />
    </instancedMesh>
  );
}
