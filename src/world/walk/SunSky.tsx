"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, Mesh, MeshBasicMaterial } from "three";
import { hour, rayStrength, sunPathAt } from "../daynight";

const DISTANCE = 900;
const SUN_RADIUS = 34;

/**
 * The sun and the moon as bright discs far out on the sky, turning with the clock. The sun disc is also the light source the god-ray
 * effect streaks from: it is hidden (so no rays) when the sun is down or it is night. `onSun` hands the mesh to the effect composer.
 */
export function SunSky({ onSun }: { onSun: (mesh: Mesh | null) => void }) {
  const camera = useThree((s) => s.camera);
  const sun = useRef<Mesh>(null);
  const moon = useRef<Mesh>(null);
  const sunMat = useMemo(() => new MeshBasicMaterial({ color: "#fff2c0", fog: false, toneMapped: false }), []);
  const moonMat = useMemo(() => new MeshBasicMaterial({ color: "#dfe8ff", fog: false, toneMapped: false }), []);
  useEffect(() => () => { sunMat.dispose(); moonMat.dispose(); }, [sunMat, moonMat]);
  useEffect(() => {
    onSun(sun.current);
    return () => onSun(null);
  }, [onSun]);
  const col = useMemo(() => new Color(), []);
  useFrame(() => {
    const s = sun.current;
    const m = moon.current;
    if (!s || !m) return;
    // In manual day the sun hangs where the light comes from; in the cycle it follows its true path and sets below the horizon.
    const path = hour.cycle ? sunPathAt(hour.tod) : hour.sun;
    const len = Math.hypot(path[0], path[1], path[2]) || 1;
    const strength = hour.cycle ? rayStrength(hour.tod, hour.night) : 1 - hour.night;
    s.visible = strength > 0.03;
    if (s.visible) {
      s.position.set(camera.position.x + (path[0] / len) * DISTANCE, camera.position.y + (path[1] / len) * DISTANCE, camera.position.z + (path[2] / len) * DISTANCE);
      s.lookAt(camera.position);
      sunMat.color.set("#fff2c0").lerp(col.set(hour.look.sun), 0.6).multiplyScalar(strength);
    }
    // The moon sits where the night light does and fades in with the dark.
    m.visible = hour.night > 0.4;
    if (m.visible) {
      const d = hour.cycle ? hour.sun : [-0.45, 0.8, 0.3];
      const l = Math.hypot(d[0], d[1], d[2]) || 1;
      m.position.set(camera.position.x + (d[0] / l) * DISTANCE, camera.position.y + (d[1] / l) * DISTANCE, camera.position.z + (d[2] / l) * DISTANCE);
      m.lookAt(camera.position);
      moonMat.color.set("#dfe8ff").multiplyScalar((hour.night - 0.4) / 0.6);
    }
  });
  return (
    <>
      <mesh ref={sun} material={sunMat} frustumCulled={false} renderOrder={-900} visible={false}>
        <circleGeometry args={[SUN_RADIUS, 24]} />
      </mesh>
      <mesh ref={moon} material={moonMat} frustumCulled={false} renderOrder={-900} visible={false}>
        <circleGeometry args={[SUN_RADIUS * 0.7, 24]} />
      </mesh>
    </>
  );
}
