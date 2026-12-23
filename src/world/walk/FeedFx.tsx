/* eslint-disable react-hooks/immutability -- sprites and crumbs are imperative three.js objects posed every frame, which this rule cannot model */
"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CanvasTexture, Color, IcosahedronGeometry, InstancedMesh, MeshToonMaterial, Object3D, Sprite, SpriteMaterial, type Group } from "three";
import { FEED_TIME, feeding } from "./feeding";
import { toonGradient } from "../materials";

/** Meals shown at once, crumbs in each pile, hearts per meal, and how long the hearts float after the meal ends. */
const MEALS = 8;
const CRUMBS = 7;
const HEARTS = 3;
const AFTER = 2.2;

function heartTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ff5a8a";
  g.strokeStyle = "#ffffff";
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(32, 54);
  g.bezierCurveTo(4, 36, 6, 10, 22, 10);
  g.bezierCurveTo(28, 10, 32, 15, 32, 19);
  g.bezierCurveTo(32, 15, 36, 10, 42, 10);
  g.bezierCurveTo(58, 10, 60, 36, 32, 54);
  g.closePath();
  g.stroke();
  g.fill();
  return new CanvasTexture(c);
}

/**
 * What feeding an animal looks like (D-106): a little pile of its food on the ground at its mouth, eaten down as it chews, and hearts
 * floating up from it as it finishes. Reads `feeding`, which the interaction starts and the herd keeps placed.
 */
export function FeedFx() {
  const crumbs = useRef<InstancedMesh>(null);
  const holder = useRef<Group>(null);
  const geo = useMemo(() => new IcosahedronGeometry(0.16, 0), []);
  const mat = useMemo(() => new MeshToonMaterial({ gradientMap: toonGradient() }), []);
  const tex = useMemo(() => heartTexture(), []);
  const sprites = useMemo(() => Array.from({ length: MEALS * HEARTS }, () => new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))), [tex]);
  const o = useMemo(() => new Object3D(), []);
  const color = useMemo(() => new Color(), []);
  useEffect(() => {
    const h = holder.current;
    for (const s of sprites) h?.add(s);
    return () => {
      for (const s of sprites) {
        s.removeFromParent();
        s.material.dispose();
      }
      geo.dispose();
      mat.dispose();
      tex.dispose();
    };
  }, [sprites, geo, mat, tex]);

  useFrame(() => {
    const m = crumbs.current;
    if (!m) return;
    const t = feeding.now;
    // The meals under way or just over, oldest first.
    const meals = [...feeding.entries.entries()].filter(([, e]) => t >= e.t0 && t < e.t0 + FEED_TIME + AFTER).slice(-MEALS);
    let n = 0;
    meals.forEach(([id, e], k) => {
      const u = (t - e.t0) / FEED_TIME;
      const fx = Math.sin(e.face);
      const fz = Math.cos(e.face);
      // The pile in front of its mouth, smaller as it is eaten; gone when the meal ends.
      if (u < 1) {
        const left = 1 - u * 0.85;
        color.set(e.food.color);
        for (let c = 0; c < CRUMBS; c++) {
          const a = c * 2.4 + id.length;
          const r = (c === 0 ? 0 : 0.18 + (c % 3) * 0.08) * e.size * 0.5;
          o.position.set(e.x + fx * e.size * 0.42 + Math.cos(a) * r, 0.05 * e.size, e.z + fz * e.size * 0.42 + Math.sin(a) * r);
          o.rotation.set(a, a * 0.7, 0);
          o.scale.setScalar(e.size * 0.5 * left * (c === 0 ? 1.4 : 1));
          o.updateMatrix();
          m.setMatrixAt(n, o.matrix);
          m.setColorAt(n, color);
          n++;
        }
      }
      // Hearts rise from it over the last part of the meal and a moment after, swaying, fading out.
      for (let h = 0; h < HEARTS; h++) {
        const s = sprites[k * HEARTS + h];
        const v = (t - e.t0 - FEED_TIME * 0.6 - h * 0.35) / (FEED_TIME * 0.4 + AFTER);
        s.visible = v > 0 && v < 1;
        if (!s.visible) continue;
        s.position.set(e.x + Math.sin(v * 7 + h * 2) * 0.35 * e.size * 0.5, e.size * (0.9 + v * 1.1), e.z + Math.cos(v * 5 + h) * 0.2 * e.size * 0.5);
        s.scale.setScalar(e.size * 0.32 * (0.6 + Math.min(1, v * 4) * 0.4));
        s.material.opacity = 1 - Math.max(0, (v - 0.6) / 0.4);
      }
    });
    for (let k = meals.length * HEARTS; k < sprites.length; k++) sprites[k].visible = false;
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  return (
    <group ref={holder}>
      <instancedMesh ref={crumbs} args={[geo, mat, MEALS * CRUMBS]} frustumCulled={false} castShadow raycast={() => null} />
    </group>
  );
}
