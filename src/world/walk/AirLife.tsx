"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from "three";
import { hash32 } from "@/lib/layout/random";
import { useWorldStore } from "@/store/world";
import { hour } from "../daynight";
import { walkState } from "./state";

const BUTTERFLIES = 22;
const BIRDS = 9;
const PETALS = 40;
const CELL = 90;
const PETAL_COLORS = ["#FFC2D9", "#FFFFFF", "#FFE08A"];
const BUTTERFLY_COLORS = ["#FFB02E", "#FF7AA8", "#8FD3FF", "#FFFFFF", "#C9A0FF"];

const h = (k: string, i: number) => (hash32(`air:${k}:${i}`) % 10_000) / 10_000;

/** Two-wing butterfly: a bow-tie of triangles in the XZ plane, flapped by scaling X. */
function wingGeometry(span: number, chord: number): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([0, 0, 0, span, 0, -chord, span, 0, chord, 0, 0, 0, -span, 0, chord, -span, 0, -chord], 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Daytime air life (style brief defect 8 and S4): butterflies near the ground, birds circling high, pink and white petals drifting down.
 * All positions are pure functions of (index, time) and wrap into a cell around the courier, so it is deterministic and costs three draw calls.
 */
export function AirLife() {
  const reduced = useWorldStore((s) => s.reducedMotion);
  const bf = useRef<InstancedMesh>(null);
  const birds = useRef<InstancedMesh>(null);
  const petals = useRef<InstancedMesh>(null);
  const wing = useMemo(() => wingGeometry(0.55, 0.4), []);
  const bird = useMemo(() => wingGeometry(2.4, 0.7), []);
  const petal = useMemo(() => wingGeometry(0.16, 0.1), []);
  const mats = useMemo(() => ({ a: new MeshBasicMaterial({ side: 2, toneMapped: false }), b: new MeshBasicMaterial({ color: "#F7F3EE", side: 2 }), c: new MeshBasicMaterial({ side: 2 }) }), []);
  useEffect(() => () => { wing.dispose(); bird.dispose(); petal.dispose(); mats.a.dispose(); mats.b.dispose(); mats.c.dispose(); }, [wing, bird, petal, mats]);
  const tmp = useMemo(() => ({ m: new Matrix4(), q: new Quaternion(), p: new Vector3(), s: new Vector3(), c: new Color(), up: new Vector3(0, 1, 0) }), []);
  const colored = useRef(false);
  useFrame(({ clock }) => {
    const bm = bf.current;
    const rm = birds.current;
    const pm = petals.current;
    if (!bm || !rm || !pm) return;
    const day = 1 - hour.night;
    const on = !reduced && day > 0.35;
    bm.visible = rm.visible = pm.visible = on;
    if (!on) return;
    if (!colored.current) {
      colored.current = true;
      for (let i = 0; i < BUTTERFLIES; i++) bm.setColorAt(i, tmp.c.set(BUTTERFLY_COLORS[i % BUTTERFLY_COLORS.length]));
      for (let i = 0; i < PETALS; i++) pm.setColorAt(i, tmp.c.set(PETAL_COLORS[i % PETAL_COLORS.length]));
      if (bm.instanceColor) bm.instanceColor.needsUpdate = true;
      if (pm.instanceColor) pm.instanceColor.needsUpdate = true;
    }
    const t = clock.elapsedTime;
    const wrap = (v: number, c: number) => c + ((((v - c + CELL / 2) % CELL) + CELL) % CELL) - CELL / 2;
    for (let i = 0; i < BUTTERFLIES; i++) {
      const ph = h("p", i) * 6.28;
      const x = wrap(h("x", i) * CELL + Math.sin(t * 0.5 + ph) * 3, walkState.x);
      const z = wrap(h("z", i) * CELL + Math.cos(t * 0.43 + ph) * 3, walkState.z);
      const y = 0.9 + h("y", i) * 2.2 + Math.sin(t * 1.7 + ph) * 0.35;
      const flap = 0.25 + Math.abs(Math.sin(t * 11 + ph));
      tmp.q.setFromAxisAngle(tmp.up, t * 0.5 + ph);
      tmp.m.compose(tmp.p.set(x, y, z), tmp.q, tmp.s.set(flap, 1, 1));
      bm.setMatrixAt(i, tmp.m);
    }
    for (let i = 0; i < BIRDS; i++) {
      const ph = h("b", i) * 6.28;
      const r = 50 + h("r", i) * 80;
      const w = (0.05 + h("w", i) * 0.04) * (i % 2 ? 1 : -1);
      const a = t * w + ph;
      const y = 38 + h("y", i) * 30 + Math.sin(t * 0.7 + ph) * 1.5;
      const flap = 0.3 + 0.7 * Math.abs(Math.sin(t * 4 + ph * 3));
      tmp.q.setFromAxisAngle(tmp.up, -a + (w > 0 ? 0 : Math.PI));
      tmp.m.compose(tmp.p.set(walkState.x + Math.cos(a) * r, y, walkState.z + Math.sin(a) * r), tmp.q, tmp.s.set(1, flap, 1));
      rm.setMatrixAt(i, tmp.m);
    }
    for (let i = 0; i < PETALS; i++) {
      const ph = h("q", i) * 6.28;
      const fall = (t * (0.5 + h("f", i) * 0.4) + h("h", i) * 10) % 10;
      const x = wrap(h("x2", i) * CELL + Math.sin(t * 0.6 + ph) * 2 + fall * 1.2, walkState.x);
      const z = wrap(h("z2", i) * CELL + Math.cos(t * 0.5 + ph) * 2, walkState.z);
      tmp.q.setFromAxisAngle(tmp.up, t + ph);
      tmp.m.compose(tmp.p.set(x, 7 - fall * 0.7, z), tmp.q, tmp.s.setScalar(0.9 + Math.sin(t * 3 + ph) * 0.3));
      pm.setMatrixAt(i, tmp.m);
    }
    bm.instanceMatrix.needsUpdate = rm.instanceMatrix.needsUpdate = pm.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={bf} args={[wing, mats.a, BUTTERFLIES]} frustumCulled={false} raycast={() => null} visible={false} />
      <instancedMesh ref={birds} args={[bird, mats.b, BIRDS]} frustumCulled={false} raycast={() => null} visible={false} />
      <instancedMesh ref={petals} args={[petal, mats.c, PETALS]} frustumCulled={false} raycast={() => null} visible={false} />
    </>
  );
}
