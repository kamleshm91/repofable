/* eslint-disable react-hooks/immutability -- the can, drops and blossoms are imperative three.js objects posed every frame, which this rule cannot model */
"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, DodecahedronGeometry, InstancedMesh, MeshBasicMaterial, MeshToonMaterial, Object3D, OctahedronGeometry, SphereGeometry, type Group } from "three";
import { toonGradient } from "../materials";
import { PLAYER_SCALE } from "./state";
import { BLOOM_TIME, POUR_TIME, bloomOf, watering } from "./watering";

/** Pours shown at once, drops per pour, beds in bloom at once, blossoms per bed, sparkles per bed. */
const POURS = 3;
const DROPS = 26;
const BEDS = 40;
const BLOSSOMS = 9;
const SPARKS = 6;
const PETALS = ["#ff6f91", "#ffd23f", "#ff9f43", "#c56cf0", "#ffffff", "#ff4d6d"] as const;

/** A fixed fraction for blossom i of a bed, from the bed's id, so its flowers open in the same places every time. */
const frac = (id: string, i: number): number => {
  let h = 2166136261 ^ i;
  for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 16777619);
  return ((h >>> 0) % 10007) / 10007;
};

/**
 * What watering a flowerbed looks like (D-110): a watering can held over the bed, tipping as it pours, drops falling in arcs onto the
 * flowers, then blossoms popping open across the bed with a few sparkles, which stay open for a while before they close. Reads
 * `watering`, which the interaction starts; this layer also keeps its clock.
 */
export function WaterFx() {
  const can = useRef<Group>(null);
  const drops = useRef<InstancedMesh>(null);
  const blooms = useRef<InstancedMesh>(null);
  const centers = useRef<InstancedMesh>(null);
  const sparks = useRef<InstancedMesh>(null);
  const gradient = useMemo(() => toonGradient(), []);
  const geo = useMemo(
    () => ({ drop: new SphereGeometry(0.05, 6, 4), petal: new DodecahedronGeometry(0.12, 0), center: new SphereGeometry(0.05, 6, 4), spark: new OctahedronGeometry(0.06, 0) }),
    [],
  );
  const mat = useMemo(
    () => ({
      drop: new MeshBasicMaterial({ color: "#8fd3ff", transparent: true, opacity: 0.85, toneMapped: false }),
      petal: new MeshToonMaterial({ gradientMap: gradient }),
      center: new MeshToonMaterial({ gradientMap: gradient, color: "#ffcf3f" }),
      spark: new MeshBasicMaterial({ color: "#fff6c2", toneMapped: false }),
    }),
    [gradient],
  );
  useEffect(
    () => () => {
      for (const g of Object.values(geo)) g.dispose();
      for (const m of Object.values(mat)) m.dispose();
    },
    [geo, mat],
  );
  const o = useMemo(() => new Object3D(), []);
  const color = useMemo(() => new Color(), []);
  const accent = useMemo(() => new Color(), []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    watering.now = t;
    const all = [...watering.entries.values()];
    const S = PLAYER_SCALE;

    // The can and its drops, for the pours under way (newest last).
    const pours = all.filter((e) => t >= e.t0 && t < e.t0 + POUR_TIME).slice(-POURS);
    const c = can.current;
    if (c) {
      const e = pours[pours.length - 1];
      c.visible = !!e;
      if (e) {
        const dx = e.bed.x - e.fromX;
        const dz = e.bed.z - e.fromZ;
        const d = Math.hypot(dx, dz) || 1;
        const u = (t - e.t0) / POUR_TIME;
        // Lifted, tipped forward while it pours, and set upright again at the end.
        const tip = 0.6 * Math.max(0, Math.min(1, (u - 0.05) / 0.1, (0.95 - u) / 0.1));
        c.position.set(e.fromX + (dx / d) * 0.7 * S, 1.05 * S, e.fromZ + (dz / d) * 0.7 * S);
        c.rotation.set(0, Math.atan2(dx, dz), 0);
        c.rotateX(tip);
      }
    }
    const dm = drops.current;
    if (dm) {
      let n = 0;
      for (const e of pours) {
        const u = (t - e.t0) / POUR_TIME;
        if (u < 0.15 || u > 0.9) continue;
        const dx = e.bed.x - e.fromX;
        const dz = e.bed.z - e.fromZ;
        const d = Math.hypot(dx, dz) || 1;
        // The spout's tip: ahead of the can, a little lower.
        const sx = e.fromX + (dx / d) * 1.25 * S;
        const sz = e.fromZ + (dz / d) * 1.25 * S;
        const sy = 1.0 * S;
        for (let i = 0; i < DROPS; i++) {
          const p = (t * 1.9 + i / DROPS) % 1;
          const a = frac(e.bed.id, i) * Math.PI * 2;
          const r = e.bed.r * 0.55 * frac(e.bed.id, i + 50);
          const ex = e.bed.x + Math.cos(a) * r;
          const ez = e.bed.z + Math.sin(a) * r;
          o.position.set(sx + (ex - sx) * p, sy + (e.bed.r * 0.5 - sy) * p * p + 0.2 * S * p * (1 - p), sz + (ez - sz) * p);
          o.rotation.set(0, 0, 0);
          o.scale.set(S, S * 1.8, S);
          o.updateMatrix();
          dm.setMatrixAt(n++, o.matrix);
        }
      }
      dm.count = n;
      dm.instanceMatrix.needsUpdate = true;
    }

    // Blossoms on every bed still in bloom, nearest-in-time first, with sparkles as they open.
    const open = all.filter((e) => t >= e.t0 && t < e.t0 + POUR_TIME + BLOOM_TIME).slice(-BEDS);
    const bm = blooms.current;
    const cm = centers.current;
    const sm = sparks.current;
    if (bm && cm && sm) {
      let n = 0;
      let s = 0;
      for (const e of open) {
        const b = bloomOf(e, t);
        const top = e.bed.r * 0.5;
        accent.set(e.bed.accent);
        for (let i = 0; i < BLOSSOMS; i++) {
          // Each blossom opens a beat after the last, with a little overshoot, so they pop open one by one across the bed.
          const local = Math.max(0, Math.min(1, b * 1.6 - i * 0.07));
          if (local <= 0) continue;
          const pop = local < 1 ? Math.sin(local * Math.PI * 0.75) / Math.sin(Math.PI * 0.75) : 1;
          const a = (i * 2.39996 + frac(e.bed.id, i) * 0.6) % (Math.PI * 2);
          const r = e.bed.r * (0.18 + 0.62 * Math.sqrt((i + 0.5) / BLOSSOMS));
          const x = e.bed.x + Math.cos(a) * r;
          const z = e.bed.z + Math.sin(a) * r;
          const y = top + 0.12 * S * pop;
          const size = S * (0.75 + frac(e.bed.id, i + 9) * 0.5) * pop;
          o.position.set(x, y, z);
          o.rotation.set(0, a, 0);
          o.scale.set(size * 1.3, size * 0.55, size * 1.3);
          o.updateMatrix();
          bm.setMatrixAt(n, o.matrix);
          // The bed's own colour for some, bright garden colours for the rest.
          bm.setColorAt(n, i % 3 === 0 ? color.copy(accent).offsetHSL(0, 0.1, 0.08) : color.set(PETALS[(i + Math.floor(frac(e.bed.id, 99) * 6)) % PETALS.length]));
          o.position.y = y + size * 0.07;
          o.scale.setScalar(size * 0.9);
          o.updateMatrix();
          cm.setMatrixAt(n, o.matrix);
          n++;
        }
        // Sparkles rise and fade in the second after the flowers open.
        const since = t - e.t0 - POUR_TIME * 0.6;
        if (since > 0 && since < 1.6) {
          for (let k = 0; k < SPARKS; k++) {
            const v = Math.min(1, since / 1.6 + k * 0.04);
            const a = k * 1.047 + frac(e.bed.id, k + 30);
            const r = e.bed.r * (0.4 + 0.5 * v);
            o.position.set(e.bed.x + Math.cos(a) * r, top + v * 1.1 * S, e.bed.z + Math.sin(a) * r);
            o.rotation.set(0, v * 6, 0);
            o.scale.setScalar(S * (1 - v) * 1.2);
            o.updateMatrix();
            sm.setMatrixAt(s++, o.matrix);
          }
        }
      }
      bm.count = n;
      cm.count = n;
      sm.count = s;
      bm.instanceMatrix.needsUpdate = true;
      cm.instanceMatrix.needsUpdate = true;
      sm.instanceMatrix.needsUpdate = true;
      if (bm.instanceColor) bm.instanceColor.needsUpdate = true;
    }
  });

  return (
    <group>
      <group ref={can} visible={false} scale={PLAYER_SCALE * 0.7}>
        {/* Body, rose spout, handle: a green tin watering can. */}
        <mesh castShadow>
          <cylinderGeometry args={[0.15, 0.17, 0.28, 12]} />
          <meshToonMaterial gradientMap={gradient} color="#4f9a6a" />
        </mesh>
        <mesh position={[0, -0.02, 0.2]} rotation={[Math.PI / 2.6, 0, 0]}>
          <cylinderGeometry args={[0.025, 0.035, 0.32, 8]} />
          <meshToonMaterial gradientMap={gradient} color="#4f9a6a" />
        </mesh>
        <mesh position={[0, 0.06, 0.36]} rotation={[Math.PI / 2.6, 0, 0]}>
          <cylinderGeometry args={[0.06, 0.03, 0.05, 10]} />
          <meshToonMaterial gradientMap={gradient} color="#c9a64a" />
        </mesh>
        <mesh position={[0, 0.12, -0.08]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.11, 0.018, 6, 14, Math.PI]} />
          <meshToonMaterial gradientMap={gradient} color="#3b7a52" />
        </mesh>
      </group>
      <instancedMesh ref={drops} args={[geo.drop, mat.drop, POURS * DROPS]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={blooms} args={[geo.petal, mat.petal, BEDS * BLOSSOMS]} frustumCulled={false} castShadow raycast={() => null} />
      <instancedMesh ref={centers} args={[geo.center, mat.center, BEDS * BLOSSOMS]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={sparks} args={[geo.spark, mat.spark, BEDS * SPARKS]} frustumCulled={false} raycast={() => null} />
    </group>
  );
}
