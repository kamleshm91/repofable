"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, MeshToonMaterial, Object3D, Vector3 } from "three";
import type { LayoutModel } from "@/types";
import { PATH_COLOR, PATH_EDGE_COLOR } from "./districtColors";
import { toonGradient } from "./materials";

/** Drawn after the district tiles, so a street shows on top of the sandy yard of the folder that holds it. */
const Y_AXIS = new Vector3(0, 1, 0);
const ROAD_ORDER = -150;
const COBBLE = PATH_COLOR;
const KERB = PATH_EDGE_COLOR;

/**
 * Cobblestones from the world position, so the pattern runs on across segments: rows of stones with every other row shifted half a stone,
 * each stone a little lighter or darker, dark mortar between them. It fades to flat colour when the stones are smaller than a pixel or two.
 */
function createCobbleMaterial(): MeshToonMaterial {
  const m = new MeshToonMaterial({ gradientMap: toonGradient(), depthWrite: false });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vRoadXZ;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvec4 roadP = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nroadP = instanceMatrix * roadP;\n#endif\nvRoadXZ = (modelMatrix * roadP).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vRoadXZ;\nfloat roadHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        {
          vec2 p = vRoadXZ / vec2(1.5, 0.9);
          float row = floor(p.y);
          p.x += row * 0.5 + roadHash(vec2(row, 3.0)) * 0.3;
          vec2 cell = fract(p);
          vec2 id = floor(p);
          float edge = min(min(cell.x, 1.0 - cell.x) * 1.5, min(cell.y, 1.0 - cell.y) * 0.9);
          float mortar = 1.0 - smoothstep(0.03, 0.09, edge);
          float stone = 0.88 + roadHash(id + row) * 0.24;
          float fw = fwidth(p.x) + fwidth(p.y);
          float k = 1.0 - smoothstep(0.35, 1.0, fw);
          diffuseColor.rgb *= mix(1.0, stone * (1.0 - 0.38 * mortar), k);
        }`,
      );
  };
  return m;
}

/** Cobbled streets along the layout's road segments: a darker kerb stripe under a paved strip. */
export function Roads({ roads }: { roads: LayoutModel["roads"] }) {
  const ref = useRef<InstancedMesh>(null);
  const material = useMemo(() => createCobbleMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);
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
        out.push({ x, z, length, width: road.width * 0.74, angle, color: KERB, y: 0.03 });
        out.push({ x, z, length, width: road.width * 0.6, angle, color: COBBLE, y: 0.035 });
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
    <instancedMesh key={strips.length} ref={ref} args={[undefined, material, strips.length]} receiveShadow frustumCulled={false} renderOrder={ROAD_ORDER} raycast={() => null}>
      <planeGeometry args={[1, 1]} />
    </instancedMesh>
  );
}

