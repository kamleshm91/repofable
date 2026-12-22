"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { BufferGeometry, Color, InstancedMesh, Matrix4, MeshBasicMaterial, MeshToonMaterial, SphereGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash32 } from "@/lib/layout/random";
import type { Light } from "@/lib/vehicles/signals";
import { armLight, signalPoles, type TownJunction } from "../junctionPlan";
import type { Monument } from "../monumentPlan";
import { toonGradient } from "../materials";
import { signAtlas } from "./signAtlas";
import { LAMP_R, LAMP_Y, LAMP_Z, monumentGeometry, PLAQUE, trafficLightGeometry } from "./streetModels";

const ON: Record<Light, string> = { red: "#FF3B30", amber: "#FFB020", green: "#43F08A" };
const OFF: Record<Light, string> = { red: "#4A1E1C", amber: "#4A3A1A", green: "#1C3A2A" };
const ORDER: readonly Light[] = ["red", "amber", "green"];

/**
 * The junctions' furniture (D-089): a traffic-light pole on every arm of a signalled junction, whose lamps change with the same clock and
 * timing the traffic obeys (`signalLight`), and the crossroads monuments with their plaques. Poles and monuments are one merged mesh;
 * the lamps one instanced mesh recoloured only when a light changes; the plaques one atlas.
 */
export function JunctionLayer({ junctions, monuments }: { junctions: readonly TownJunction[]; monuments: readonly Monument[] }) {
  const poles = useMemo(() => signalPoles(junctions), [junctions]);
  const geo = useMemo(() => {
    const parts: BufferGeometry[] = [];
    const m = new Matrix4();
    if (poles.length) {
      const pole = trafficLightGeometry();
      for (const p of poles) parts.push(pole.clone().applyMatrix4(m.makeRotationY(p.rotationY).setPosition(p.x, 0, p.z)));
      pole.dispose();
    }
    for (const mo of monuments) parts.push(monumentGeometry(mo, hash32(mo.id)).applyMatrix4(m.makeRotationY(mo.rotationY).setPosition(mo.x, 0, mo.z)));
    if (parts.length === 0) return null;
    const merged = mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    return merged;
  }, [poles, monuments]);
  const mat = useMemo(() => new MeshToonMaterial({ gradientMap: toonGradient(), vertexColors: true }), []);
  const lampGeo = useMemo(() => new SphereGeometry(LAMP_R, 12, 8).scale(1, 1, 0.5), []);
  // Lit lamps glow at night as well as by day: unlit by the scene, not tone-mapped.
  const lampMat = useMemo(() => new MeshBasicMaterial({ toneMapped: false }), []);
  const plaques = useMemo(() => signAtlas(monuments.map((mo) => ({ label: mo.label, x: mo.x, z: mo.z, rotationY: mo.rotationY, rect: PLAQUE[mo.kind] }))), [monuments]);
  const plaqueMat = useMemo(() => (plaques ? new MeshToonMaterial({ gradientMap: toonGradient(), map: plaques.texture, transparent: true, alphaTest: 0.2 }) : null), [plaques]);
  const lamps = useRef<InstancedMesh>(null);
  const shown = useRef<Array<Light | null>>([]);

  useLayoutEffect(() => {
    const inst = lamps.current;
    if (!inst) return;
    const m = new Matrix4();
    const local = new Matrix4();
    poles.forEach((p, i) => {
      m.makeRotationY(p.rotationY).setPosition(p.x, 0, p.z);
      LAMP_Y.forEach((y, k) => inst.setMatrixAt(i * 3 + k, local.copy(m).multiply(new Matrix4().makeTranslation(0, y, LAMP_Z + 0.02))));
    });
    inst.instanceMatrix.needsUpdate = true;
    // Every lamp starts unlit; colouring them now also creates the colour attribute before the first draw.
    poles.forEach((_, i) => ORDER.forEach((c, k) => inst.setColorAt(i * 3 + k, new Color(OFF[c]))));
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    shown.current = poles.map(() => null);
  }, [poles]);

  const color = useMemo(() => new Color(), []);
  useFrame(({ clock }) => {
    const inst = lamps.current;
    if (!inst || poles.length === 0) return;
    const t = clock.elapsedTime;
    let dirty = false;
    poles.forEach((p, i) => {
      const light = armLight(p.j, p.a, t);
      if (shown.current[i] === light) return;
      shown.current[i] = light;
      ORDER.forEach((c, k) => inst.setColorAt(i * 3 + k, color.set(c === light ? ON[c] : OFF[c])));
      dirty = true;
    });
    if (dirty && inst.instanceColor) inst.instanceColor.needsUpdate = true;
  });

  useEffect(
    () => () => {
      geo?.dispose();
      mat.dispose();
      lampGeo.dispose();
      lampMat.dispose();
      plaques?.geometry.dispose();
      plaques?.texture.dispose();
      plaqueMat?.dispose();
    },
    [geo, mat, lampGeo, lampMat, plaques, plaqueMat],
  );
  return (
    <group>
      {geo && <mesh geometry={geo} material={mat} castShadow receiveShadow raycast={() => null} />}
      {poles.length > 0 && <instancedMesh key={`lamps${poles.length}`} ref={lamps} args={[lampGeo, lampMat, poles.length * 3]} frustumCulled={false} raycast={() => null} />}
      {plaques && plaqueMat && <mesh geometry={plaques.geometry} material={plaqueMat} raycast={() => null} />}
    </group>
  );
}
