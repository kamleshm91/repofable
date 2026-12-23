"use client";

import { useEffect, useMemo } from "react";
import { BufferGeometry, Float32BufferAttribute, Matrix4, MeshToonMaterial, ShapeUtils, Vector2 } from "three";
import { signAtlas } from "./signAtlas";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash32 } from "@/lib/layout/random";
import type { LayoutModel } from "@/types";
import { planMarkets, STALL, type MarketPlan } from "../marketPlan";
import { plazaOutline, segDist, type Pt } from "../plazaShape";
import { toonGradient } from "../materials";
import { createCobbleMaterial } from "../Roads";
import { bedGeometry, cratesGeometry, planterGeometry, SIGN, stallGeometry } from "./marketModels";
import { monumentGeometry, PLAQUE } from "./streetModels";

/** Drawn after the roads (like the old plaza disc), so a street's end never shows on top of the square's paving. */
const PLAZA_ORDER = -84;
const PAVING = "#E6D6B8";
const KERB = "#B7A07E";
const INNER = "#F1E6CF";

/** A flat polygon at height y, in world space (the cobble shader reads world x and z), facing up. */
function flatPolygon(loops: ReadonlyArray<readonly Pt[]>, y: number): BufferGeometry {
  const pos: number[] = [];
  for (const loop of loops) {
    const contour = loop.map((p) => new Vector2(p.x, p.z));
    // The triangulator wants counter-clockwise in its own (x, y) frame; our loops are CCW in (x, z), the same winding.
    for (const [a, b, c] of ShapeUtils.triangulateShape(contour, [])) {
      // Wound to face +y in three's right-handed frame (x, z swapped handedness).
      for (const i of [a, c, b]) pos.push(loop[i].x, y, loop[i].z);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** The band between two loops of the same length, point for point, skipping quads `skip` says no to (a way in through the kerb). */
function band(outer: readonly Pt[], inner: readonly Pt[], y: number, skip: (p: Pt) => boolean): BufferGeometry {
  const pos: number[] = [];
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length;
    const mid = { x: (outer[i].x + inner[j].x) / 2, z: (outer[i].z + inner[j].z) / 2 };
    if (skip(mid)) continue;
    const [a, b, c, d] = [outer[i], outer[j], inner[j], inner[i]];
    for (const p of [a, c, b, a, d, c]) pos.push(p.x, y, p.z);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

const circle = (x: number, z: number, r: number, n = 48): Pt[] => Array.from({ length: n }, (_, i) => ({ x: x + Math.cos((i / n) * Math.PI * 2) * r, z: z + Math.sin((i / n) * Math.PI * 2) * r }));

/** The square's ground (D-108): the paving to its kerb, the pale paths and the rosette, and the kerbs, broken where a path runs in. */
function groundGeometry(plan: MarketPlan) {
  const onPath = (p: Pt, pad: number) => plan.paths.some((q) => segDist(p.x, p.z, { x: q.x0, z: q.z0 }, { x: q.x1, z: q.z1 }) < q.half + pad);
  const pale = plan.paths.map((q) => {
    const dx = q.x1 - q.x0;
    const dz = q.z1 - q.z0;
    const d = Math.hypot(dx, dz) || 1;
    const nx = (-dz / d) * q.half;
    const nz = (dx / d) * q.half;
    // Counter-clockwise in (x, z).
    const quad = [
      { x: q.x0 - nx, z: q.z0 - nz },
      { x: q.x1 - nx, z: q.z1 - nz },
      { x: q.x1 + nx, z: q.z1 + nz },
      { x: q.x0 + nx, z: q.z0 + nz },
    ];
    const area = quad.reduce((s, p, i) => s + p.x * quad[(i + 1) % 4].z - quad[(i + 1) % 4].x * p.z, 0);
    return area > 0 ? quad : quad.reverse();
  });
  return {
    paving: flatPolygon([plan.outline], 0.02),
    pale: flatPolygon([...pale, circle(plan.x, plan.z, plan.rosette)], 0.024),
    kerb: mergeGeometries([
      band(plazaOutline(plan.shape, -0.15), plazaOutline(plan.shape, 0.5), 0.028, (p) => onPath(p, 0.1)),
      band(circle(plan.x, plan.z, plan.rosette + 0.1, 64), circle(plan.x, plan.z, plan.rosette - 0.25, 64), 0.03, (p) => onPath(p, 0.05)),
    ])!,
  };
}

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
  for (const b of plan.islands) place(bedGeometry(b.r, b.kind), b.x, b.z, 0);
  for (const mo of plan.sculptures) place(monumentGeometry(mo, hash32(mo.id)), mo.x, mo.z, mo.rotationY);
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

function signs(plan: MarketPlan) {
  return signAtlas([
    ...plan.stalls.map((s) => ({ label: s.label, x: s.x, z: s.z, rotationY: s.rotationY, rect: SIGN })),
    ...plan.sculptures.map((mo) => ({ label: mo.label, x: mo.x, z: mo.z, rotationY: mo.rotationY, rect: PLAQUE[mo.kind] })),
  ]);
}

/**
 * The market square (D-086, D-108): stone paving to its own kerb, pale paths from the ways in to a pale round with the fountain, raised
 * beds and a sculpture, and the stalls of the repo's top-level folders along its edge with their names on the signs. Benches, lamps,
 * trees, flowers and the fountain come from the shared prop kit; festoon lights are `StringLights`, on the plan's posts.
 */
export function MarketLayer({ layout }: { layout: LayoutModel }) {
  // Every square (D-111): the market square and the neighbourhood squares of a bigger town.
  const plans = useMemo(() => planMarkets(layout), [layout]);
  return (
    <group>
      {plans.map((p) => (
        <Square key={`${p.x},${p.z}`} plan={p} />
      ))}
    </group>
  );
}

function Square({ plan }: { plan: MarketPlan }) {
  const paving = useMemo(() => createCobbleMaterial(PAVING), []);
  const flat = useMemo(() => new MeshToonMaterial({ gradientMap: toonGradient(), vertexColors: true }), []);
  const kerbMat = useMemo(() => new MeshToonMaterial({ gradientMap: toonGradient(), color: KERB, depthWrite: false }), []);
  const innerMat = useMemo(() => createCobbleMaterial(INNER), []);
  const geo = useMemo(() => marketGeometry(plan), [plan]);
  const sign = useMemo(() => signs(plan), [plan]);
  const signMat = useMemo(() => (sign ? new MeshToonMaterial({ gradientMap: toonGradient(), map: sign.texture, transparent: true, alphaTest: 0.2 }) : null), [sign]);
  const ground = useMemo(() => groundGeometry(plan), [plan]);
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
  return (
    <group>
      <mesh geometry={ground.paving} material={paving} receiveShadow renderOrder={PLAZA_ORDER} raycast={() => null} />
      <mesh geometry={ground.pale} material={innerMat} receiveShadow renderOrder={PLAZA_ORDER + 1} raycast={() => null} />
      <mesh geometry={ground.kerb} material={kerbMat} receiveShadow renderOrder={PLAZA_ORDER + 2} raycast={() => null} />
      {geo && <mesh geometry={geo} material={flat} castShadow receiveShadow raycast={() => null} />}
      {sign && signMat && <mesh geometry={sign.geometry} material={signMat} raycast={() => null} />}
    </group>
  );
}

export { STALL };
