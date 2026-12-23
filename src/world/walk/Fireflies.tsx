"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, CylinderGeometry, Euler, InstancedMesh, Matrix4, MeshBasicMaterial, MeshToonMaterial, Quaternion, SphereGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash32 } from "@/lib/layout/random";
import { hour } from "../daynight";
import { toonGradient } from "../materials";
import { insectWing } from "./insects";
import { walkState } from "./state";
import { watering } from "./watering";

/** Fewer than before (70), each a little beetle you can see when it passes (D-114). */
const COUNT = 36;
/** Side of the repeating square the lights live in; the courier is always near its middle, so they seem to fill the whole town. */
const CELL = 110;

/** Position of firefly `i` at time `t`: a fixed home in the repeating cell, drifting in small loops. Pure, so it is testable and deterministic. */
export function fireflyBase(i: number): { x: number; z: number; y: number; phase: number } {
  const h = (k: string) => (hash32(`firefly:${i}:${k}`) % 10_000) / 10_000;
  return { x: h("x") * CELL, z: h("z") * CELL, y: 0.8 + h("y") * 4, phase: h("p") * Math.PI * 2 };
}

/** The beetle: head with its shield, a thorax, folded wing cases and antennae. The glowing tail is a mesh of its own. */
function beetleBody() {
  const parts = [
    new SphereGeometry(0.06, 8, 6).scale(1, 0.8, 1.3).translate(0, 0.01, 0.06),
    new SphereGeometry(0.04, 8, 6).translate(0, 0.01, 0.15),
    // Wing cases over the back, open a little in flight.
    ...[-1, 1].map((s) => new SphereGeometry(0.05, 8, 6).scale(0.7, 0.45, 2).rotateY(s * 0.25).translate(s * 0.035, 0.04, -0.02)),
    ...[-1, 1].map((s) => new CylinderGeometry(0.005, 0.005, 0.12, 4).rotateX(Math.PI / 2 - 0.4).rotateY(s * 0.4).translate(s * 0.03, 0.04, 0.21)),
  ];
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  parts.forEach((p) => p.dispose());
  return g ?? new SphereGeometry(0.06);
}

/**
 * Fireflies after dark (D-114): small beetles with a glowing tail that pulses, wings beating above the back, and a soft halo so the light
 * still reads from across a street. Most of them hover over the flower beds near the courier, the rest drift in a cell round them.
 */
export function Fireflies() {
  const body = useRef<InstancedMesh>(null);
  const tail = useRef<InstancedMesh>(null);
  const halo = useRef<InstancedMesh>(null);
  const wl = useRef<InstancedMesh>(null);
  const wr = useRef<InstancedMesh>(null);
  const bases = useMemo(() => Array.from({ length: COUNT }, (_, i) => fireflyBase(i)), []);
  const geos = useMemo(
    () => ({
      body: beetleBody(),
      tail: new SphereGeometry(0.06, 8, 6).scale(1, 0.85, 1.5).translate(0, 0, -0.1),
      halo: new SphereGeometry(1, 8, 6),
      wl: insectWing(1, 0.26, 0.1, [0.85, 0.9, 1]),
      wr: insectWing(-1, 0.26, 0.1, [0.85, 0.9, 1]),
    }),
    [],
  );
  const mats = useMemo(
    () => ({
      body: new MeshToonMaterial({ color: "#3A2A22", gradientMap: toonGradient() }),
      tail: new MeshBasicMaterial({ color: "#E6FF7A", toneMapped: false }),
      halo: new MeshBasicMaterial({ color: "#D8FF6A", transparent: true, opacity: 0.22, depthWrite: false, blending: AdditiveBlending, toneMapped: false }),
      wing: new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, side: 2, depthWrite: false }),
    }),
    [],
  );
  useEffect(
    () => () => {
      Object.values(geos).forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    },
    [geos, mats],
  );
  const tmp = useMemo(() => ({ m: new Matrix4(), q: new Quaternion(), qf: new Quaternion(), e: new Euler(), p: new Vector3(), s: new Vector3() }), []);
  // The flower beds near the courier, picked again every few seconds.
  const beds = useRef<Array<{ x: number; z: number }>>([]);
  const picked = useRef(-10);
  useFrame(({ clock }) => {
    const meshes = [body.current, tail.current, halo.current, wl.current, wr.current];
    if (meshes.some((m) => !m)) return;
    const [bm, tm, hm, lm, rm] = meshes as InstancedMesh[];
    const night = Math.max(0, (hour.night - 0.35) / 0.65);
    const on = night > 0.01;
    for (const m of meshes) m!.visible = on;
    if (!on) return;
    const t = clock.elapsedTime;
    if (t - picked.current > 3) {
      picked.current = t;
      beds.current = watering.index.beds
        .filter((b) => Math.hypot(b.x - walkState.x, b.z - walkState.z) < 60)
        .sort((p, q) => (p.id < q.id ? -1 : 1))
        .map((b) => ({ x: b.x, z: b.z }));
    }
    const wrap = (v: number, c: number) => c + ((((v - c + CELL / 2) % CELL) + CELL) % CELL) - CELL / 2;
    bases.forEach((b, i) => {
      // Two in three keep to a flower bed when there is one near; the rest wander the cell.
      const bed = i % 3 !== 2 && beds.current.length ? beds.current[(i * 5) % beds.current.length] : null;
      const cx = bed ? bed.x : wrap(b.x, walkState.x);
      const cz = bed ? bed.z : wrap(b.z, walkState.z);
      const r = bed ? 1.4 + (i % 4) * 0.5 : 2.5;
      const a = t * (0.45 + (i % 5) * 0.08) + b.phase;
      const x = cx + Math.sin(a) * r + Math.sin(t * 1.7 + b.phase) * 0.3;
      const z = cz + Math.cos(a * 0.8) * r;
      const y = (bed ? 0.7 + (b.y - 0.8) * 0.45 : b.y) + Math.sin(t + b.phase) * 0.5;
      const heading = Math.atan2(Math.cos(a) * r, -Math.sin(a * 0.8) * r * 0.8);
      // A slow pulse: on for a moment, then nearly dark, out of step with its neighbours.
      const pulse = Math.pow(0.5 + 0.5 * Math.sin(t * 2.2 + b.phase * 3), 2);
      const k = night * (0.25 + 0.75 * pulse);
      tmp.p.set(x, y, z);
      tmp.q.setFromEuler(tmp.e.set(-0.2, heading, 0, "YXZ"));
      tmp.s.setScalar(1.6 * Math.min(1, night * 2));
      tmp.m.compose(tmp.p, tmp.q, tmp.s);
      bm.setMatrixAt(i, tmp.m);
      tmp.s.multiplyScalar(0.7 + 0.3 * pulse);
      tmp.m.compose(tmp.p, tmp.q, tmp.s);
      tm.setMatrixAt(i, tmp.m);
      tmp.m.compose(tmp.p, tmp.q, tmp.s.setScalar(0.45 * k));
      hm.setMatrixAt(i, tmp.m);
      const flap = 0.5 + 0.7 * (0.5 + 0.5 * Math.sin(t * 38 + b.phase));
      tmp.s.setScalar(1.6 * Math.min(1, night * 2));
      for (const [m, sign] of [[lm, 1], [rm, -1]] as const) {
        tmp.qf.setFromEuler(tmp.e.set(0, 0, sign * flap));
        tmp.m.compose(tmp.p.set(x, y + 0.06 * tmp.s.x, z), tmp.q.clone().multiply(tmp.qf), tmp.s);
        m.setMatrixAt(i, tmp.m);
        tmp.p.set(x, y, z);
      }
    });
    for (const m of meshes) m!.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={body} args={[geos.body, mats.body, COUNT]} frustumCulled={false} raycast={() => null} visible={false} />
      <instancedMesh ref={tail} args={[geos.tail, mats.tail, COUNT]} frustumCulled={false} raycast={() => null} visible={false} />
      <instancedMesh ref={halo} args={[geos.halo, mats.halo, COUNT]} frustumCulled={false} raycast={() => null} visible={false} />
      <instancedMesh ref={wl} args={[geos.wl, mats.wing, COUNT]} frustumCulled={false} raycast={() => null} visible={false} />
      <instancedMesh ref={wr} args={[geos.wr, mats.wing, COUNT]} frustumCulled={false} raycast={() => null} visible={false} />
    </>
  );
}
