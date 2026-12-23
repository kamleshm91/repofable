"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferGeometry, Color, CylinderGeometry, Euler, Float32BufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, MeshToonMaterial, Quaternion, SphereGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { toonGradient } from "../materials";
import { watering } from "./watering";
import { hash32 } from "@/lib/layout/random";
import { useWorldStore } from "@/store/world";
import { hour } from "../daynight";
import { birdBody, birdWing, petalGeometry } from "./insects";
import { walkState } from "./state";

/** A few, near flowers: a butterfly is something to notice, not a swarm (D-113). */
const BUTTERFLIES = 8;
const BIRDS = 9;
/** Blossom petals on the breeze: fewer than before (40), each a real petal tumbling as it falls (D-115). */
const PETALS = 28;
const CELL = 90;
const PETAL_COLORS = ["#FFC2D9", "#FFFFFF", "#FFE08A"];
const BUTTERFLY_COLORS = ["#FFB02E", "#FF7AA8", "#8FD3FF", "#FFFFFF", "#C9A0FF"];

const h = (k: string, i: number) => (hash32(`air:${k}:${i}`) % 10_000) / 10_000;

/**
 * One butterfly wing, fore and hind, flat in the XZ plane with its hinge along the body (z): x outward, z forward. `side` mirrors it.
 * Vertex shade (times the instance colour): dark at the root, bright across the middle, a dark rim, like a painted wing.
 */
function butterflyWing(side: 1 | -1): BufferGeometry {
  const fore: Array<[number, number]> = [[0.04, 0.1], [0.2, 0.2], [0.38, 0.24], [0.5, 0.17], [0.52, 0.06], [0.4, -0.02], [0.2, -0.03]];
  const hind: Array<[number, number]> = [[0.16, -0.06], [0.32, -0.12], [0.38, -0.26], [0.3, -0.38], [0.16, -0.36], [0.06, -0.22]];
  const pos: number[] = [];
  const col: number[] = [];
  const v = (x: number, z: number, shade: number) => {
    pos.push(side * x, 0, z);
    col.push(shade, shade, shade);
  };
  for (const [rim, root] of [[fore, [0, 0.02]], [hind, [0, -0.04]]] as const) {
    const inner = rim.map(([x, z]) => [root[0] + (x - root[0]) * 0.72, root[1] + (z - root[1]) * 0.72] as const);
    for (let i = 0; i < rim.length - 1; i++) {
      const a = inner[i];
      const b = inner[i + 1];
      v(root[0], root[1], 0.45);
      v(a[0], a[1], 1);
      v(b[0], b[1], 1);
      v(a[0], a[1], 1);
      v(rim[i][0], rim[i][1], 0.22);
      v(rim[i + 1][0], rim[i + 1][1], 0.22);
      v(a[0], a[1], 1);
      v(rim[i + 1][0], rim[i + 1][1], 0.22);
      v(b[0], b[1], 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** The body: a slim abdomen, a thorax and head, and two antennae curving forward. */
function butterflyBody(): BufferGeometry {
  const parts = [
    new SphereGeometry(0.045, 8, 6).scale(1, 1, 3.4).translate(0, 0, -0.08),
    new SphereGeometry(0.05, 8, 6).translate(0, 0.005, 0.06),
    new SphereGeometry(0.035, 8, 6).translate(0, 0.01, 0.12),
    ...[-1, 1].map((s) => new CylinderGeometry(0.006, 0.006, 0.2, 4).rotateX(Math.PI / 2 - 0.5).rotateY(s * 0.35).translate(s * 0.035, 0.06, 0.2)),
    ...[-1, 1].map((s) => new SphereGeometry(0.016, 6, 4).translate(s * 0.07, 0.11, 0.28)),
  ];
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  parts.forEach((p) => p.dispose());
  return g ?? new SphereGeometry(0.05);
}

/**
 * Daytime air life (style brief defect 8 and S4): butterflies near the ground, birds circling high, pink and white petals drifting down.
 * All positions are pure functions of (index, time) and wrap into a cell around the courier, so it is deterministic and costs three draw calls.
 */
export function AirLife() {
  const reduced = useWorldStore((s) => s.reducedMotion);
  const bf = useRef<InstancedMesh>(null);
  const bfR = useRef<InstancedMesh>(null);
  const bfBody = useRef<InstancedMesh>(null);
  const birds = useRef<InstancedMesh>(null);
  const birdL = useRef<InstancedMesh>(null);
  const birdR = useRef<InstancedMesh>(null);
  const petals = useRef<InstancedMesh>(null);
  const wing = useMemo(() => butterflyWing(1), []);
  const wingR = useMemo(() => butterflyWing(-1), []);
  const body = useMemo(() => butterflyBody(), []);
  const bird = useMemo(() => birdBody(2.4), []);
  const birdWings = useMemo(() => [birdWing(1, 2.4), birdWing(-1, 2.4)] as const, []);
  const petal = useMemo(() => petalGeometry(0.42), []);
  const mats = useMemo(
    () => ({
      a: new MeshBasicMaterial({ side: 2, toneMapped: false, vertexColors: true }),
      body: new MeshToonMaterial({ color: "#2B2420", gradientMap: toonGradient() }),
      b: new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() }),
      bw: new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient(), side: 2 }),
      c: new MeshBasicMaterial({ side: 2, vertexColors: true }),
    }),
    [],
  );
  useEffect(
    () => () => {
      wing.dispose();
      wingR.dispose();
      body.dispose();
      bird.dispose();
      birdWings.forEach((g) => g.dispose());
      petal.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    },
    [wing, wingR, body, bird, birdWings, petal, mats],
  );
  const tmp = useMemo(() => ({ m: new Matrix4(), q: new Quaternion(), qf: new Quaternion(), e: new Euler(), p: new Vector3(), s: new Vector3(), c: new Color(), up: new Vector3(0, 1, 0) }), []);
  // Where each butterfly is flying round: a flower bed near the courier, eased towards so a change of bed is a flight, not a jump.
  const homes = useRef(Array.from({ length: BUTTERFLIES }, () => ({ x: NaN, z: NaN, tx: 0, tz: 0 })));
  const chosen = useRef(-10);
  const lastT = useRef(0);
  const colored = useRef(false);
  useFrame(({ clock }) => {
    const bm = bf.current;
    const bmR = bfR.current;
    const bb = bfBody.current;
    const rm = birds.current;
    const rl = birdL.current;
    const rr = birdR.current;
    const pm = petals.current;
    if (!bm || !bmR || !bb || !rm || !rl || !rr || !pm) return;
    const day = 1 - hour.night;
    const on = !reduced && day > 0.35;
    bm.visible = bmR.visible = bb.visible = rm.visible = rl.visible = rr.visible = pm.visible = on;
    if (!on) return;
    if (!colored.current) {
      colored.current = true;
      for (let i = 0; i < BUTTERFLIES; i++) {
        bm.setColorAt(i, tmp.c.set(BUTTERFLY_COLORS[i % BUTTERFLY_COLORS.length]));
        bmR.setColorAt(i, tmp.c);
      }
      if (bmR.instanceColor) bmR.instanceColor.needsUpdate = true;
      for (let i = 0; i < PETALS; i++) pm.setColorAt(i, tmp.c.set(PETAL_COLORS[i % PETAL_COLORS.length]));
      if (bm.instanceColor) bm.instanceColor.needsUpdate = true;
      if (pm.instanceColor) pm.instanceColor.needsUpdate = true;
    }
    const t = clock.elapsedTime;
    const wrap = (v: number, c: number) => c + ((((v - c + CELL / 2) % CELL) + CELL) % CELL) - CELL / 2;
    // Every two seconds: the flower beds near the courier, each butterfly to one of them (or a spot in the cell round the courier).
    if (t - chosen.current > 2) {
      chosen.current = t;
      const near = watering.index.beds
        .filter((b) => Math.hypot(b.x - walkState.x, b.z - walkState.z) < 55)
        .sort((p, q) => (p.id < q.id ? -1 : 1));
      homes.current.forEach((home, i) => {
        const bed = near.length ? near[(i * 7 + Math.floor(h("bed", i) * near.length)) % near.length] : null;
        home.tx = bed ? bed.x : wrap(h("x", i) * CELL, walkState.x);
        home.tz = bed ? bed.z : wrap(h("z", i) * CELL, walkState.z);
        if (Number.isNaN(home.x)) {
          home.x = home.tx;
          home.z = home.tz;
        }
      });
    }
    const dt = Math.min(0.1, Math.max(0, t - lastT.current));
    lastT.current = t;
    for (let i = 0; i < BUTTERFLIES; i++) {
      const ph = h("p", i) * 6.28;
      const home = homes.current[i];
      // Ease towards its bed at a butterfly's pace (about 3 units a second).
      const dx = home.tx - home.x;
      const dz = home.tz - home.z;
      const d = Math.hypot(dx, dz);
      const stepLen = Math.min(d, 3 * dt);
      if (d > 1e-6) {
        home.x += (dx / d) * stepLen;
        home.z += (dz / d) * stepLen;
      }
      // A wandering loop round the bed: two circles of different speeds, so the path never quite repeats.
      const r1 = 1.6 + h("r1", i) * 1.4;
      const w1 = 0.55 + h("w1", i) * 0.35;
      const a1 = t * w1 + ph;
      const a2 = t * 1.9 + ph * 2;
      const x = home.x + Math.cos(a1) * r1 + Math.cos(a2) * 0.35;
      const z = home.z + Math.sin(a1) * r1 + Math.sin(a2) * 0.35;
      // Facing where it flies (the derivative of that path).
      const vx = -Math.sin(a1) * r1 * w1 - Math.sin(a2) * 0.35 * 1.9;
      const vz = Math.cos(a1) * r1 * w1 + Math.cos(a2) * 0.35 * 1.9;
      const heading = Math.atan2(vx, vz);
      const beat = t * 13 + ph;
      // Wings sweep from nearly flat to high above the back; the body bobs on each downstroke.
      const flap = 0.15 + 1.15 * (0.5 + 0.5 * Math.sin(beat));
      const y = 0.9 + h("y", i) * 1.6 + Math.sin(t * 1.3 + ph) * 0.3 + Math.sin(beat) * 0.05;
      tmp.p.set(x, y, z);
      tmp.q.setFromEuler(tmp.e.set(-0.25, heading, 0, "YXZ"));
      tmp.s.setScalar(1.15);
      tmp.m.compose(tmp.p, tmp.q, tmp.s);
      bb.setMatrixAt(i, tmp.m);
      tmp.qf.setFromEuler(tmp.e.set(0, 0, flap));
      tmp.m.compose(tmp.p, tmp.q.clone().multiply(tmp.qf), tmp.s);
      bm.setMatrixAt(i, tmp.m);
      tmp.qf.setFromEuler(tmp.e.set(0, 0, -flap));
      tmp.m.compose(tmp.p, tmp.q.multiply(tmp.qf), tmp.s);
      bmR.setMatrixAt(i, tmp.m);
    }
    for (let i = 0; i < BIRDS; i++) {
      const ph = h("b", i) * 6.28;
      const r = 50 + h("r", i) * 80;
      const w = (0.05 + h("w", i) * 0.04) * (i % 2 ? 1 : -1);
      const a = t * w + ph;
      const y = 38 + h("y", i) * 30 + Math.sin(t * 0.7 + ph) * 1.5;
      // Gulls beat their wings for a few seconds, then glide on them held in a shallow V, banking into the circle (D-114).
      const cycle = (t * 0.18 + h("g", i) * 3) % 1;
      const beating = cycle < 0.4 ? Math.sin((cycle / 0.4) * Math.PI) : 0;
      const flap = 0.12 + beating * 0.6 * Math.sin(t * 5.5 + ph * 3);
      const heading = Math.atan2(-Math.sin(a) * w, Math.cos(a) * w);
      tmp.p.set(walkState.x + Math.cos(a) * r, y, walkState.z + Math.sin(a) * r);
      tmp.q.setFromEuler(tmp.e.set(0, heading, (w > 0 ? 1 : -1) * 0.28, "YXZ"));
      tmp.s.setScalar(1);
      tmp.m.compose(tmp.p, tmp.q, tmp.s);
      rm.setMatrixAt(i, tmp.m);
      for (const [m, sign] of [[rl, 1], [rr, -1]] as const) {
        tmp.qf.setFromEuler(tmp.e.set(0, 0, sign * flap));
        tmp.m.compose(tmp.p, tmp.q.clone().multiply(tmp.qf), tmp.s);
        m.setMatrixAt(i, tmp.m);
      }
    }
    for (let i = 0; i < PETALS; i++) {
      const ph = h("q", i) * 6.28;
      const fall = (t * (0.5 + h("f", i) * 0.4) + h("h", i) * 10) % 10;
      const x = wrap(h("x2", i) * CELL + Math.sin(t * 0.6 + ph) * 2 + fall * 1.2, walkState.x);
      const z = wrap(h("z2", i) * CELL + Math.cos(t * 0.5 + ph) * 2, walkState.z);
      // Tumbling: spinning about the vertical while it rocks and flips, slow and then quick, the way a petal falls.
      const flutter = Math.sin(t * 2.3 + ph * 2);
      tmp.q.setFromEuler(tmp.e.set(flutter * 1.1 + Math.sin(t * 0.9 + ph) * 0.6, t * (0.8 + h("s", i) * 0.9) + ph, Math.cos(t * 1.7 + ph) * 0.7, "YXZ"));
      // A side-to-side swoop as it falls, a falling leaf's pendulum.
      tmp.m.compose(tmp.p.set(x + flutter * 0.6, 7 - fall * 0.7 + Math.abs(flutter) * 0.15, z), tmp.q, tmp.s.setScalar(1));
      pm.setMatrixAt(i, tmp.m);
    }
    bm.instanceMatrix.needsUpdate = bmR.instanceMatrix.needsUpdate = bb.instanceMatrix.needsUpdate = rm.instanceMatrix.needsUpdate = rl.instanceMatrix.needsUpdate = rr.instanceMatrix.needsUpdate = pm.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={bf} args={[wing, mats.a, BUTTERFLIES]} frustumCulled={false} raycast={() => null} visible={false} />
      <instancedMesh ref={bfR} args={[wingR, mats.a, BUTTERFLIES]} frustumCulled={false} raycast={() => null} visible={false} />
      <instancedMesh ref={bfBody} args={[body, mats.body, BUTTERFLIES]} frustumCulled={false} raycast={() => null} visible={false} />
      <instancedMesh ref={birds} args={[bird, mats.b, BIRDS]} frustumCulled={false} raycast={() => null} visible={false} />
      <instancedMesh ref={birdL} args={[birdWings[0], mats.bw, BIRDS]} frustumCulled={false} raycast={() => null} visible={false} />
      <instancedMesh ref={birdR} args={[birdWings[1], mats.bw, BIRDS]} frustumCulled={false} raycast={() => null} visible={false} />
      <instancedMesh ref={petals} args={[petal, mats.c, PETALS]} frustumCulled={false} raycast={() => null} visible={false} />
    </>
  );
}
