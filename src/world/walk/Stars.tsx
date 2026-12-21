"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferGeometry, Float32BufferAttribute, Points, PointsMaterial } from "three";
import { hash32 } from "@/lib/layout/random";
import { hour } from "../daynight";

const COUNT = 420;

/** Positions of the stars on the upper sky sphere (unit vectors, y > 0.05), seeded by index so the sky is the same every night. */
export function starDirections(count = COUNT): Float32Array {
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const h = (k: string) => (hash32(`star:${i}:${k}`) % 10_000) / 10_000;
    const y = 0.05 + h("y") * 0.95;
    const a = h("a") * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    out[i * 3] = Math.cos(a) * r;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = Math.sin(a) * r;
  }
  return out;
}

/** Small white pinpoints that fade in as night falls. They follow the camera, so they stay at infinity, and cost nothing by day. */
export function Stars({ radius = 1000 }: { radius?: number }) {
  const camera = useThree((s) => s.camera);
  const points = useRef<Points>(null);
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(starDirections().map((v) => v * radius), 3));
    return g;
  }, [radius]);
  const material = useMemo(() => new PointsMaterial({ color: "#ffffff", size: 2.4, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }), []);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useFrame(() => {
    const p = points.current;
    if (!p) return;
    const k = Math.max(0, (hour.night - 0.55) / 0.45);
    p.visible = k > 0.01;
    if (!p.visible) return;
    p.position.copy(camera.position);
    setOpacity(material, k * 0.9);
  });
  return <points ref={points} geometry={geometry} material={material} frustumCulled={false} renderOrder={-950} visible={false} raycast={() => null} />;
}

function setOpacity(m: PointsMaterial, v: number) {
  m.opacity = v;
}
