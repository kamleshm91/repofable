"use client";

import { useEffect, useMemo } from "react";
import { type BufferGeometry, Matrix4, MeshToonMaterial } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash32 } from "@/lib/layout/random";
import { toonGradient } from "../materials";
import type { TurningCircle } from "../turningCircles";
import { shade } from "./marketModels";
import { Mesher } from "./vehicles/builder";

const STONE = "#E6DCCB";
const STONE_DARK = "#C9BBA4";
const SOIL = "#6B4A2E";
const LEAF = "#3FAE4A";
const BARK = "#7A4E2C";
const FLOWERS = ["#FF5C8A", "#FFD23A", "#FF8A3D", "#B57CFF", "#FFFFFF", "#4FC3F7"] as const;

/**
 * The planter in the middle of a turning circle (D-095): a raised round bed with a stone rim, a little round-crowned tree (or a clump of
 * shrubs) and a ring of flowers, coloured by the circle's own seed. Local frame, centred on the circle.
 */
export function planterGeometry(c: TurningCircle, seed: number): BufferGeometry {
  const m = new Mesher({ lite: true });
  const r = c.planter;
  m.cyl(r, r + 0.08, 0.55, STONE_DARK, [0, 0.27, 0], [0, 0, 0], 24);
  m.cyl(r + 0.05, r + 0.05, 0.12, STONE, [0, 0.6, 0], [0, 0, 0], 24);
  m.cyl(r - 0.2, r - 0.2, 0.08, SOIL, [0, 0.64, 0], [0, 0, 0], 24);
  const flower = FLOWERS[seed % FLOWERS.length];
  const second = FLOWERS[(seed >>> 4) % FLOWERS.length];
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2 + (seed % 7) * 0.1;
    m.bead(0.16, LEAF, [Math.cos(a) * (r - 0.45), 0.78, Math.sin(a) * (r - 0.45)]);
    m.flower(0.13, k % 2 ? flower : second, [Math.cos(a) * (r - 0.45), 0.98, Math.sin(a) * (r - 0.45)], 0.2, a);
  }
  if ((seed >>> 8) % 3 !== 0) {
    m.cyl(0.13, 0.2, 1.9, BARK, [0, 1.6, 0], [0, 0, 0], 8);
    m.ball(1.05, LEAF, [0, 3.05, 0], [1, 0.9, 1]);
    m.ball(0.7, shade(LEAF, 0.12), [0.45, 3.45, 0.25]);
    m.ball(0.65, shade(LEAF, -0.1), [-0.4, 2.8, -0.3]);
  } else {
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      m.ball(0.62, shade(LEAF, k * 0.07 - 0.05), [Math.cos(a) * 0.5, 1.15, Math.sin(a) * 0.5], [1, 0.85, 1]);
    }
    m.flower(0.2, flower, [0, 1.75, 0], 0.25);
  }
  return m.build();
}

/** Every turning circle's planter, merged into one mesh. The paving itself is drawn by `Roads`. */
export function TurningCircleLayer({ circles }: { circles: readonly TurningCircle[] }) {
  const geo = useMemo(() => {
    if (circles.length === 0) return null;
    const mtx = new Matrix4();
    const parts = circles.map((c) => planterGeometry(c, hash32(c.id)).applyMatrix4(mtx.makeTranslation(c.x, 0, c.z)));
    const merged = mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    return merged;
  }, [circles]);
  const mat = useMemo(() => new MeshToonMaterial({ gradientMap: toonGradient(), vertexColors: true }), []);
  useEffect(
    () => () => {
      geo?.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  if (!geo) return null;
  return <mesh geometry={geo} material={mat} castShadow receiveShadow />;
}
