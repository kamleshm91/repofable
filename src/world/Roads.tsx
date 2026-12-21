"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, Object3D, Vector3 } from "three";
import type { LayoutModel } from "@/types";
import { PATH_COLOR, PATH_EDGE_COLOR } from "./districtColors";
import { toonGradient } from "./materials";

/** Drawn after the district tiles, so a street shows on top of the sandy yard of the folder that holds it. */
const Y_AXIS = new Vector3(0, 1, 0);
const ROAD_ORDER = -150;
const COBBLE = PATH_COLOR;
const KERB = PATH_EDGE_COLOR;

/** Narrow sand paths along the layout's street segments (the only sand in the town): a path with a darker edge. */
export function Roads({ roads }: { roads: LayoutModel["roads"] }) {
  const ref = useRef<InstancedMesh>(null);
  const strips = useMemo(() => {
    const out: Array<{ x: number; z: number; length: number; width: number; angle: number; color: string; y: number }> = [];
    for (const road of roads) {
      for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1];
        const b = road.points[i];
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        if (length < 0.5) continue;
        const x = (a.x + b.x) / 2;
        const z = (a.z + b.z) / 2;
        const angle = Math.atan2(b.x - a.x, b.z - a.z);
        out.push({ x, z, length, width: road.width * 0.62, angle, color: KERB, y: 0.03 });
        out.push({ x, z, length, width: road.width * 0.46, angle, color: COBBLE, y: 0.035 });
      }
    }
    return out;
  }, [roads]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new Object3D();
    const color = new Color();
    strips.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      // Plane lies in xy; rotate it flat, then spin about the vertical axis.
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.rotateOnWorldAxis(Y_AXIS, s.angle);
      dummy.scale.set(s.width, s.length, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.set(s.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [strips]);

  if (strips.length === 0) return null;
  return (
    <instancedMesh key={strips.length} ref={ref} args={[undefined, undefined, strips.length]} receiveShadow frustumCulled={false} renderOrder={ROAD_ORDER} raycast={() => null}>
      <planeGeometry args={[1, 1]} />
      <meshToonMaterial gradientMap={toonGradient()} depthWrite={false} />
    </instancedMesh>
  );
}

