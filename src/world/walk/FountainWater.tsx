"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, MeshBasicMaterial, Object3D, RingGeometry, SphereGeometry } from "three";
import type { FountainSpot } from "./fountains";
import { walkState } from "./state";

/** Fountains played at once (the nearest), drops in each jet, drops spilling from each bowl, ripples on each basin. */
const LIVE = 14;
const JET = 14;
const SPILL = 18;
const RINGS = 3;
const WATER = new Color("#7FD0F0");
const FOAM = new Color("#ffffff");

/**
 * Running water (D-112): from every fountain's spout a jet rises and falls back into its upper bowl, water spills all round the bowl's
 * rim into the basin, and rings spread across the basin and fade. Only the fountains nearest the courier play (a town has a dozen or so,
 * most out of sight); the choice is made twice a second.
 */
export function FountainWater({ spots }: { spots: readonly FountainSpot[] }) {
  const drops = useRef<InstancedMesh>(null);
  const rings = useRef<InstancedMesh>(null);
  const geo = useMemo(() => ({ drop: new SphereGeometry(0.07, 6, 4), ring: new RingGeometry(0.86, 1, 28).rotateX(-Math.PI / 2) }), []);
  const mat = useMemo(
    () => ({
      drop: new MeshBasicMaterial({ color: "#d8f3ff", transparent: true, opacity: 0.9, toneMapped: false }),
      ring: new MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false }),
    }),
    [],
  );
  useEffect(
    () => () => {
      geo.drop.dispose();
      geo.ring.dispose();
      mat.drop.dispose();
      mat.ring.dispose();
    },
    [geo, mat],
  );
  const o = useMemo(() => new Object3D(), []);
  const c = useMemo(() => new Color(), []);
  const live = useRef<FountainSpot[]>([]);
  const picked = useRef(-1);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const dm = drops.current;
    const rm = rings.current;
    if (!dm || !rm) return;
    if (t - picked.current > 0.5 || picked.current < 0) {
      picked.current = t;
      const { x, z } = walkState;
      live.current = [...spots].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, LIVE);
    }
    let n = 0;
    let r = 0;
    live.current.forEach((f, fi) => {
      const size = f.basinR / 1.5;
      // The jet: up from the spout and back down into the upper bowl, each drop on its own arc round the spout.
      for (let i = 0; i < JET; i++) {
        const p = (t * 1.15 + i / JET + fi * 0.13) % 1;
        const a = i * 2.39996 + fi;
        const out = f.bowlR * 0.75 * p;
        o.position.set(f.x + Math.cos(a) * out, f.spoutY + f.jet * 4 * p * (1 - p) - (f.spoutY - f.bowlY) * p * p, f.z + Math.sin(a) * out);
        o.scale.set(size, size * 1.6, size);
        o.updateMatrix();
        dm.setMatrixAt(n++, o.matrix);
      }
      // The spill: over the bowl's rim all round, falling faster and a little outward into the basin.
      for (let k = 0; k < SPILL; k++) {
        const q = (t * 0.95 + ((k * 7) % SPILL) / SPILL + fi * 0.29) % 1;
        const a = (k / SPILL) * Math.PI * 2 + fi * 0.4;
        const rad = f.bowlR * (1.02 + 0.3 * q);
        o.position.set(f.x + Math.cos(a) * rad, f.bowlY - (f.bowlY - f.basinY) * q * q, f.z + Math.sin(a) * rad);
        o.scale.set(size * 0.9, size * (1.4 + q * 1.4), size * 0.9);
        o.updateMatrix();
        dm.setMatrixAt(n++, o.matrix);
      }
      // Ripples: rings from where the spill lands out to the basin's edge, white at first and fading into the water.
      for (let j = 0; j < RINGS; j++) {
        const u = (t * 0.4 + j / RINGS + fi * 0.21) % 1;
        const rad = f.bowlR * 1.25 + (f.basinR * 0.95 - f.bowlR * 1.25) * u;
        o.position.set(f.x, f.basinY + 0.03, f.z);
        o.scale.set(rad, 1, rad);
        o.updateMatrix();
        rm.setMatrixAt(r, o.matrix);
        rm.setColorAt(r, c.copy(FOAM).lerp(WATER, u));
        r++;
      }
      // And a small ring on the upper bowl, where the jet falls back.
      const v = (t * 0.7 + fi * 0.37) % 1;
      o.position.set(f.x, f.bowlY + 0.02, f.z);
      o.scale.set(f.bowlR * (0.35 + 0.55 * v), 1, f.bowlR * (0.35 + 0.55 * v));
      o.updateMatrix();
      rm.setMatrixAt(r, o.matrix);
      rm.setColorAt(r, c.copy(FOAM).lerp(WATER, v));
      r++;
    });
    dm.count = n;
    rm.count = r;
    dm.instanceMatrix.needsUpdate = true;
    rm.instanceMatrix.needsUpdate = true;
    if (rm.instanceColor) rm.instanceColor.needsUpdate = true;
  });

  if (spots.length === 0) return null;
  return (
    <group>
      <instancedMesh ref={drops} args={[geo.drop, mat.drop, LIVE * (JET + SPILL)]} frustumCulled={false} raycast={() => null} />
      <instancedMesh ref={rings} args={[geo.ring, mat.ring, LIVE * (RINGS + 1)]} frustumCulled={false} raycast={() => null} renderOrder={3} />
    </group>
  );
}
