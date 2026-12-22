"use client";

import { useEffect, useMemo } from "react";
import { BufferAttribute, BufferGeometry, CanvasTexture, Matrix4, MeshToonMaterial, RingGeometry, CircleGeometry, SRGBColorSpace } from "three";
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

const ROW = 64;
/** The folder names, one row each in a canvas, and a quad per stall's sign board that shows its row: one texture, one draw call. */
function signs(plan: MarketPlan): { geometry: BufferGeometry; texture: CanvasTexture } | null {
  const n = plan.stalls.length;
  if (n === 0 || typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round((ROW * SIGN.w) / SIGN.h);
  canvas.height = ROW * n;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    plan.stalls.forEach((s, i) => {
      ctx.font = `800 ${ROW * 0.62}px system-ui, sans-serif`;
      ctx.fillStyle = "#5A3418";
      ctx.fillText(s.label, canvas.width / 2, ROW * (i + 0.54), canvas.width * 0.92);
    });
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const pos: number[] = [];
  const uv: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const m = new Matrix4();
  plan.stalls.forEach((s, i) => {
    m.makeRotationY(s.rotationY).setPosition(s.x, 0, s.z);
    const e = m.elements;
    const v0 = 1 - (i + 1) / n;
    const v1 = 1 - i / n;
    const corners: Array<[number, number, number, number]> = [
      [-SIGN.w / 2, SIGN.y - SIGN.h / 2, 0, v0],
      [SIGN.w / 2, SIGN.y - SIGN.h / 2, 1, v0],
      [SIGN.w / 2, SIGN.y + SIGN.h / 2, 1, v1],
      [-SIGN.w / 2, SIGN.y + SIGN.h / 2, 0, v1],
    ];
    const base = pos.length / 3;
    for (const [lx, ly, u, v] of corners) {
      const lz = SIGN.z + 0.012;
      pos.push(e[0] * lx + e[8] * lz + e[12], ly, e[2] * lx + e[10] * lz + e[14]);
      uv.push(u, v);
      nrm.push(e[8], 0, e[10]);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(nrm), 3));
  geometry.setIndex(idx);
  return { geometry, texture };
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
