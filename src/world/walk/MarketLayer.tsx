"use client";

import { useEffect, useMemo } from "react";
import { BufferGeometry, Matrix4, MeshToonMaterial, RingGeometry, CircleGeometry } from "three";
import { signAtlas } from "./signAtlas";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { LayoutModel } from "@/types";
import { planMarket, STALL, type MarketPlan } from "../marketPlan";
import { toonGradient } from "../materials";
import { createCobbleMaterial } from "../Roads";
import { cratesGeometry, planterGeometry, SIGN, stallGeometry } from "./marketModels";

/** Drawn after the roads (like the old plaza disc), so a street's end never shows on top of the square's paving. */
const PLAZA_ORDER = -84;
const PAVING = "#E6D6B8";
const KERB = "#B7A07E";
const INNER = "#F1E6CF";

/** Every stall, crate stack and planter of the market in one geometry, in world space: one draw call for the whole market. */
function marketGeometry(plan: MarketPlan): BufferGeometry | null {
  const parts: BufferGeometry[] = [];
  const m = new Matrix4();
  const place = (g: BufferGeometry, x: number, z: number, rotationY: number) => {
    g.applyMatrix4(m.makeRotationY(rotationY).setPosition(x, 0, z));
    parts.push(g);
  };
  for (const s of plan.stalls) place(stallGeometry(s), s.x, s.z, s.rotationY);
  for (const c of plan.crates) place(cratesGeometry(), c.x, c.z, c.rotationY);
  for (const p of plan.planters) place(planterGeometry(), p.x, p.z, 0);
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

function signs(plan: MarketPlan) {
  return signAtlas(plan.stalls.map((s) => ({ label: s.label, x: s.x, z: s.z, rotationY: s.rotationY, rect: SIGN })));
}

/**
 * The market square (D-086): stone paving with a kerb, a lighter seating circle round the fountain, and the stalls of the repo's
 * top-level folders round the rim with their names on the signs. Benches, lamps and the fountain come from the shared prop kit;
 * festoon lights are `StringLights`, on the plan's posts.
 */
export function MarketLayer({ layout }: { layout: LayoutModel }) {
  const plan = useMemo(() => planMarket(layout), [layout]);
  const paving = useMemo(() => createCobbleMaterial(PAVING), []);
  const flat = useMemo(() => new MeshToonMaterial({ gradientMap: toonGradient(), vertexColors: true }), []);
  const kerbMat = useMemo(() => new MeshToonMaterial({ gradientMap: toonGradient(), color: KERB, depthWrite: false }), []);
  const innerMat = useMemo(() => createCobbleMaterial(INNER), []);
  const geo = useMemo(() => (plan ? marketGeometry(plan) : null), [plan]);
  const sign = useMemo(() => (plan ? signs(plan) : null), [plan]);
  const signMat = useMemo(() => (sign ? new MeshToonMaterial({ gradientMap: toonGradient(), map: sign.texture, transparent: true, alphaTest: 0.2 }) : null), [sign]);
  const ground = useMemo(() => {
    if (!plan) return null;
    const seat = plan.benches.length ? plan.fountainR + 5 : plan.fountainR + 2;
    return {
      disc: new CircleGeometry(plan.radius, 64),
      kerb: new RingGeometry(plan.radius - 0.55, plan.radius + 0.15, 64),
      inner: new CircleGeometry(seat, 48),
      innerKerb: new RingGeometry(seat - 0.25, seat + 0.1, 48),
    };
  }, [plan]);
  useEffect(
    () => () => {
      paving.dispose();
      flat.dispose();
      kerbMat.dispose();
      innerMat.dispose();
      geo?.dispose();
      sign?.geometry.dispose();
      sign?.texture.dispose();
      signMat?.dispose();
      if (ground) Object.values(ground).forEach((g) => g.dispose());
    },
    [paving, flat, kerbMat, innerMat, geo, sign, signMat, ground],
  );
  if (!plan || !ground) return null;
  return (
    <group>
      <group position={[plan.x, 0, plan.z]} rotation-x={-Math.PI / 2}>
        <mesh geometry={ground.disc} material={paving} position-z={0.02} receiveShadow renderOrder={PLAZA_ORDER} raycast={() => null} />
        <mesh geometry={ground.inner} material={innerMat} position-z={0.024} receiveShadow renderOrder={PLAZA_ORDER + 1} raycast={() => null} />
        <mesh geometry={ground.innerKerb} material={kerbMat} position-z={0.026} receiveShadow renderOrder={PLAZA_ORDER + 2} raycast={() => null} />
        <mesh geometry={ground.kerb} material={kerbMat} position-z={0.026} receiveShadow renderOrder={PLAZA_ORDER + 2} raycast={() => null} />
      </group>
      {geo && <mesh geometry={geo} material={flat} castShadow receiveShadow raycast={() => null} />}
      {sign && signMat && <mesh geometry={sign.geometry} material={signMat} raycast={() => null} />}
    </group>
  );
}

export { STALL };
