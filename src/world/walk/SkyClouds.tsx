"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, Matrix4, MeshToonMaterial, Quaternion, Vector3 } from "three";
import { useWorldStore } from "@/store/world";
import { hour } from "../daynight";
import { toonGradient } from "../materials";
import { QUALITY_SETTINGS } from "../quality";
import { PUFFS_PER_CLOUD, cloudXAt, planSkyCloud, wrapAround } from "./skyPlan";
import { walkState } from "./state";

/** A plain function, so the lint rule about editing hook values does not trip over a per-frame material tweak. */
function setGlow(material: MeshToonMaterial, v: number) {
  material.emissiveIntensity = v;
}

/**
 * Soft cloud banks drifting on the wind. Each cloud is a few squashed spheres; they wrap round the courier so the sky is never empty,
 * ignore fog (they sit well past the fog), and take their colour from the hour: white by day, peach at dusk, slate at night.
 * They write depth, so the sun's rays are blocked behind them.
 */
export function SkyClouds() {
  const quality = useWorldStore((s) => s.quality);
  const reduced = useWorldStore((s) => s.reducedMotion);
  const count = QUALITY_SETTINGS[quality].clouds + 6;
  const clouds = useMemo(() => Array.from({ length: count }, (_, i) => planSkyCloud(i)), [count]);
  const mesh = useRef<InstancedMesh>(null);
  const material = useMemo(() => new MeshToonMaterial({ gradientMap: toonGradient(), color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 0.8, fog: false }), []);
  useEffect(() => () => material.dispose(), [material]);
  const tmp = useMemo(() => ({ m: new Matrix4(), q: new Quaternion(), p: new Vector3(), s: new Vector3(), c: new Color() }), []);
  const seen = useRef(-1);
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    if (seen.current !== hour.version) {
      seen.current = hour.version;
      // Darker base colour: the bright yellow key light would otherwise push the white banks to cream.
      material.color.set(hour.look.cloud).multiplyScalar(0.6);
      material.emissive.set(hour.look.cloud);
      // Self-lit a little less at night, so the banks go dim instead of glowing.
      setGlow(material, 0.8 - 0.5 * hour.night);
    }
    const t = reduced ? 0 : clock.elapsedTime;
    let n = 0;
    for (const c of clouds) {
      const x = wrapAround(cloudXAt(c, t), walkState.x);
      const z = wrapAround(c.z, walkState.z);
      for (const p of c.puffs) {
        // Flat underside: squash in y.
        tmp.m.compose(tmp.p.set(x + p.dx, c.y + p.dy, z + p.dz), tmp.q, tmp.s.set(p.r, p.r * 0.5, p.r * 0.85));
        m.setMatrixAt(n++, tmp.m);
      }
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh key={count} ref={mesh} args={[undefined, material, count * PUFFS_PER_CLOUD]} frustumCulled={false} raycast={() => null}>
      <icosahedronGeometry args={[1, 1]} />
    </instancedMesh>
  );
}
