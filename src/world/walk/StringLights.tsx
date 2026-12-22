"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, CylinderGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, MeshToonMaterial, Quaternion, SphereGeometry, Vector3 } from "three";
import type { LayoutModel } from "@/types";
import { plazaRadius } from "../decor";
import { hour } from "../daynight";
import { toonGradient } from "../materials";

const POLES = 7;
const BULBS_PER_SPAN = 12;
const POLE_H = 7.4;
const SAG = 1.1;
const COLORS = ["#FFD36B", "#FF8FB5", "#8FD3FF", "#FFF2C2", "#B9F08A"];

/**
 * Festoon lights over the market square (S4): a ring of slim posts joined by sagging strings of coloured bulbs. By day they are soft pastel
 * beads; as night falls the bulbs brighten and swell, so the square is the warm heart of the town after dark. One draw call for bulbs, one for posts.
 */
export function StringLights({ layout }: { layout: LayoutModel }) {
  const square = layout.landmarks.find((l) => l.kind === "square");
  const radius = useMemo(() => plazaRadius(layout) * 0.97, [layout]);
  const bulbs = useRef<InstancedMesh>(null);
  const poles = useRef<InstancedMesh>(null);
  const bulbGeo = useMemo(() => new SphereGeometry(0.13, 8, 6), []);
  const poleGeo = useMemo(() => new CylinderGeometry(0.1, 0.14, POLE_H, 6), []);
  const bulbMat = useMemo(() => new MeshBasicMaterial({ toneMapped: false }), []);
  const poleMat = useMemo(() => new MeshToonMaterial({ gradientMap: toonGradient(), color: "#6B3F22" }), []);
  useEffect(() => () => { bulbGeo.dispose(); poleGeo.dispose(); bulbMat.dispose(); poleMat.dispose(); }, [bulbGeo, poleGeo, bulbMat, poleMat]);
  const tmp = useMemo(() => ({ m: new Matrix4(), q: new Quaternion(), p: new Vector3(), s: new Vector3(), c: new Color() }), []);
  const written = useRef(false);
  const seen = useRef(-1);
  useEffect(() => { written.current = false; }, [square]);
  useFrame(() => {
    const b = bulbs.current;
    const pl = poles.current;
    if (!b || !pl || !square) return;
    if (!written.current) {
      written.current = true;
      const ring = (i: number) => ({ x: square.x + Math.cos((i / POLES) * Math.PI * 2) * radius, z: square.z + Math.sin((i / POLES) * Math.PI * 2) * radius });
      for (let i = 0; i < POLES; i++) {
        const a = ring(i);
        pl.setMatrixAt(i, tmp.m.compose(tmp.p.set(a.x, POLE_H / 2, a.z), tmp.q.identity(), tmp.s.set(1, 1, 1)));
      }
      let n = 0;
      for (let i = 0; i < POLES; i++) {
        const a = ring(i);
        const c = ring((i + 1) % POLES);
        for (let k = 0; k < BULBS_PER_SPAN; k++) {
          const t = (k + 0.5) / BULBS_PER_SPAN;
          const sag = Math.sin(Math.PI * t) * SAG;
          b.setMatrixAt(n, tmp.m.compose(tmp.p.set(a.x + (c.x - a.x) * t, POLE_H - 0.3 - sag, a.z + (c.z - a.z) * t), tmp.q.identity(), tmp.s.set(1, 1, 1)));
          b.setColorAt(n, tmp.c.set(COLORS[(n + i) % COLORS.length]));
          n++;
        }
      }
      b.instanceMatrix.needsUpdate = pl.instanceMatrix.needsUpdate = true;
      if (b.instanceColor) b.instanceColor.needsUpdate = true;
    }
    if (seen.current !== hour.version) {
      seen.current = hour.version;
      // Pastel by day, full-bright and a touch larger at night.
      const k = 0.55 + 0.9 * hour.night;
      bulbMat.color.setScalar(k);
      b.scale.setScalar(1);
    }
  });
  if (!square) return null;
  return (
    <>
      <instancedMesh ref={poles} args={[poleGeo, poleMat, POLES]} frustumCulled={false} castShadow />
      <instancedMesh ref={bulbs} args={[bulbGeo, bulbMat, POLES * BULBS_PER_SPAN]} frustumCulled={false} raycast={() => null} />
    </>
  );
}
