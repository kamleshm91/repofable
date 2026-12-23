"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { CircleGeometry, Color, InstancedMesh, MeshToonMaterial, Object3D, PlaneGeometry, Vector3 } from "three";
import type { LayoutModel } from "@/types";
import { roadProfile } from "@/lib/vehicles/profile";
import { joinedStreets } from "@/lib/vehicles/join";
import type { ParkingPad } from "@/lib/vehicles/parking";
import { inJunctionBox, junctionMarks, type TownJunction } from "./junctionPlan";
import type { TurningCircle } from "./turningCircles";
import type { DoorPath } from "./doorPaths";
import { PATH_COLOR, PATH_EDGE_COLOR, mixHex } from "./districtColors";
import { toonGradient } from "./materials";
import { LOOKDEV } from "./lookdev";

/** Drawn after the district tiles, so a street shows on top of the sandy yard of the folder that holds it. */
const Y_AXIS = new Vector3(0, 1, 0);
const ROAD_ORDER = -150;
const KERB = PATH_EDGE_COLOR;

/**
 * Cobblestones from the world position, so the pattern runs on across segments: rows of stones with every other row shifted half a stone,
 * each stone a little lighter or darker, dark mortar between them. It fades to flat colour when the stones are smaller than a pixel or two.
 */
export function createCobbleMaterial(color?: string): MeshToonMaterial {
  const m = new MeshToonMaterial({ gradientMap: toonGradient(), depthWrite: false, ...(color ? { color } : {}) });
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

/** A soft verge of bare soil beside the kerb: opaque at the road, fading out into the grass across the strip's width (defect 1: soil near paths). */
function createSoilMaterial(radial = false): MeshToonMaterial {
  const m = new MeshToonMaterial({ gradientMap: toonGradient(), color: LOOKDEV.ground.soil, transparent: true, depthWrite: false });
  // A strip fades across its width; a disc (a turning circle's verge) fades towards its rim.
  const edge = radial ? "0.5 - length(vSoilUv - 0.5)" : "min(vSoilUv.x, 1.0 - vSoilUv.x)";
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vSoilUv;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSoilUv = uv;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vSoilUv;")
      .replace("#include <color_fragment>", `#include <color_fragment>\ndiffuseColor.a *= 0.75 * smoothstep(0.0, ${radial ? "0.12" : "0.28"}, ${edge});`);
  };
  m.customProgramCacheKey = () => (radial ? "soil-radial" : "soil");
  return m;
}

type Layer = "soil" | "walk" | "kerb" | "road" | "mark";
/** A flat piece of street: a rectangle, or (`disc`) a circle of diameter `width`, for the turning circles (D-095). */
type Strip = { x: number; z: number; length: number; width: number; angle: number; color: string; y: number; layer: Layer; disc?: true };
const LAYERS: readonly Layer[] = ["soil", "walk", "kerb", "road", "mark"];

const WALK_COLOR = mixHex(PATH_COLOR, "#ffffff", 0.38);
const ROAD_COLOR = mixHex(PATH_COLOR, "#7a6a58", 0.22);
const MARK_COLOR = "#FFF3D1";
/** Garden walks (D-103): paving a shade greyer than the footpaths, so a walk reads as the house's own and not as more street. */
const DOOR_PATH_COLOR = mixHex(WALK_COLOR, "#a39d94", 0.3);

/** Distance from a point to a segment. */
function segDist(px: number, pz: number, a: { x: number; z: number }, b: { x: number; z: number }): number {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.min(1, Math.max(0, ((px - a.x) * ex + (pz - a.z) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(px - (a.x + ex * t), pz - (a.z + ez * t));
}

/**
 * Streets as they are driven and walked (see `roadProfile`): a soil verge, a light footpath on each side, a dark kerb line, the cobbled
 * carriageway between, and on two-lane streets a dashed centre line. Layers are emitted all footpaths first, then all carriageways, so at a
 * junction the crossing street's carriageway runs clean through the other's footpath instead of being cut by it.
 */
export function planStrips(roads: LayoutModel["roads"], junctions: readonly TownJunction[] = [], circles: readonly TurningCircle[] = [], pads: readonly ParkingPad[] = [], doorPaths: readonly DoorPath[] = []): Strip[] {
  const out: Strip[] = [];
  // Garden walks first, in the footpath layer: a kerb-dark edge, then the stones. Each street's own footpath, emitted after them, covers
  // the end a walk tucks under it, so the walk runs into the footpath with no seam.
  for (const s of doorPathStrips(doorPaths)) out.push(s);
  const other = (id: string, x: number, z: number): boolean => {
    for (const r of roads) {
      if (r.id === id || r.kind === "path") continue;
      const reach = r.width / 2 + 1.4;
      for (let i = 1; i < r.points.length; i++) if (segDist(x, z, r.points[i - 1], r.points[i]) < reach) return true;
    }
    return false;
  };
  /**
   * Where a street's end meets another street: how far to carry its carriageway on (to the other's centre line for a T, half a carriageway
   * to square off an L corner), and in which direction. Without it the crossing street's footpath runs unbroken across the mouth of the
   * side street, like a wall between them.
   */
  const joinAt = (road: LayoutModel["roads"][number], end: { x: number; z: number }, prev: { x: number; z: number }) => {
    let best: { d: number; qx: number; qz: number; other: LayoutModel["roads"][number] } | null = null as { d: number; qx: number; qz: number; other: LayoutModel["roads"][number] } | null;
    for (const r of roads) {
      if (r === road || r.kind === "path") continue;
      for (let i = 1; i < r.points.length; i++) {
        const a = r.points[i - 1];
        const b = r.points[i];
        const ex = b.x - a.x;
        const ez = b.z - a.z;
        const t = Math.min(1, Math.max(0, ((end.x - a.x) * ex + (end.z - a.z) * ez) / (ex * ex + ez * ez || 1)));
        const qx = a.x + ex * t;
        const qz = a.z + ez * t;
        const d = Math.hypot(end.x - qx, end.z - qz);
        if (d < r.width / 2 + 1.5 && (!best || d < best.d)) best = { d, qx, qz, other: r };
      }
    }
    if (!best) return null;
    if (best.d > 0.05) return { len: best.d, dx: (best.qx - end.x) / best.d, dz: (best.qz - end.z) / best.d };
    // Landing exactly on the other street's centre line (a joined T): its own strips already reach it. Only a true end-to-end meeting is an L corner.
    const endToEnd = best.other.points.some((p) => Math.hypot(p.x - end.x, p.z - end.z) < 0.5);
    if (!endToEnd) return null;
    const len = Math.hypot(end.x - prev.x, end.z - prev.z) || 1;
    return { len: roadProfile(best.other.width).carriage / 2, dx: (end.x - prev.x) / len, dz: (end.z - prev.z) / len };
  };
  for (const road of roads) {
    const prof = roadProfile(road.width);
    const n = road.points.length;
    const loop = n > 3 && Math.hypot(road.points[0].x - road.points[n - 1].x, road.points[0].z - road.points[n - 1].z) < 1;
    if (road.kind !== "path" && n >= 2 && !loop) {
      for (const [end, prev] of [[road.points[0], road.points[1]], [road.points[n - 1], road.points[n - 2]]] as const) {
        const j = joinAt(road, end, prev);
        if (!j || j.len < 0.1) continue;
        const angle = Math.atan2(j.dx, j.dz);
        const x = end.x + (j.dx * j.len) / 2;
        const z = end.z + (j.dz * j.len) / 2;
        out.push({ x, z, length: j.len, angle, width: prof.carriage + 0.7, color: KERB, y: 0.034, layer: "kerb" });
        out.push({ x, z, length: j.len, angle, width: prof.carriage, color: ROAD_COLOR, y: 0.038, layer: "road" });
      }
    }
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (length < 0.5) continue;
      const x = (a.x + b.x) / 2;
      const z = (a.z + b.z) / 2;
      const angle = Math.atan2(b.x - a.x, b.z - a.z);
      // Where a curved street (the ring road's corners) bends, the pieces overlap a little so no wedge of grass shows at the outer edge.
      const bend = (i > 1 || loop) && (i < n - 1 || loop) ? road.width * 0.14 : i > 1 || i < n - 1 ? road.width * 0.07 : 0;
      const base = { x, z, length: length + bend, angle };
      out.push({ ...base, width: road.width * 1.05, color: "#ffffff", y: 0.026, layer: "soil" });
      if (road.kind === "path") {
        // A footpath between districts: a single light strip with a dark edge.
        out.push({ ...base, width: road.width * 0.9, color: KERB, y: 0.03, layer: "kerb" });
        out.push({ ...base, width: road.width * 0.72, color: WALK_COLOR, y: 0.035, layer: "road" });
        continue;
      }
      out.push({ ...base, width: road.width, color: WALK_COLOR, y: 0.03, layer: "walk" });
      out.push({ ...base, width: prof.carriage + 0.7, color: KERB, y: 0.034, layer: "kerb" });
      out.push({ ...base, width: prof.carriage, color: ROAD_COLOR, y: 0.038, layer: "road" });
      if (prof.lanes === 2) {
        // Dashes along the centre line; none where another street crosses.
        const dx = (b.x - a.x) / length;
        const dz = (b.z - a.z) / length;
        for (let d = 1.6; d + 2.4 < length; d += 5) {
          const mx = a.x + dx * (d + 1.2);
          const mz = a.z + dz * (d + 1.2);
          if (other(road.id, mx, mz) || inJunctionBox(junctions, mx, mz)) continue;
          out.push({ x: mx, z: mz, length: 2.4, width: 0.34, angle, color: MARK_COLOR, y: 0.042, layer: "mark" });
        }
      }
    }
  }
  // Turning circles: the same layers as a street, round (verge, footpath, kerb, carriageway), past the street's end.
  for (const c of circles) {
    const disc = { x: c.x, z: c.z, angle: 0, disc: true as const };
    out.push({ ...disc, width: (c.outer + 1.2) * 2, length: (c.outer + 1.2) * 2, color: "#ffffff", y: 0.026, layer: "soil" });
    out.push({ ...disc, width: c.outer * 2, length: c.outer * 2, color: WALK_COLOR, y: 0.03, layer: "walk" });
    out.push({ ...disc, width: (c.carriage + 0.35) * 2, length: (c.carriage + 0.35) * 2, color: KERB, y: 0.034, layer: "kerb" });
    out.push({ ...disc, width: c.carriage * 2, length: c.carriage * 2, color: ROAD_COLOR, y: 0.038, layer: "road" });
  }
  // Lay-bys and car parks (D-099): cobbles like the carriageway inside a kerb, on a little verge, with white bay lines.
  for (const p of pads) {
    const tx = Math.sin(p.angle);
    const tz = Math.cos(p.angle);
    const base = { x: p.x, z: p.z, angle: p.angle };
    out.push({ ...base, length: p.length + 1.4, width: p.depth + 1.4, color: "#ffffff", y: 0.026, layer: "soil" });
    out.push({ ...base, length: p.length + 0.5, width: p.depth + 0.5, color: KERB, y: 0.033, layer: "kerb" });
    out.push({ ...base, length: p.length, width: p.depth, color: ROAD_COLOR, y: 0.037, layer: "road" });
    const bay = p.length / p.bays;
    const across = Math.atan2(p.nx, p.nz);
    for (let i = 0; i <= p.bays; i++) {
      // Lines between the bays (and at both ends) run across the pad, from the street side to most of its depth.
      const u = -p.length / 2 + i * bay;
      const v = p.kind === "carpark" ? 0.45 : 0;
      out.push({ x: p.x + tx * u + p.nx * v, z: p.z + tz * u + p.nz * v, length: p.depth * (p.kind === "carpark" ? 0.8 : 0.7), width: 0.2, angle: across, color: "#FFFFFF", y: 0.043, layer: "mark" });
    }
    // A car park's bays end at a line along the back.
    if (p.kind === "carpark") out.push({ x: p.x + p.nx * (p.depth / 2 - 0.35), z: p.z + p.nz * (p.depth / 2 - 0.35), length: p.length - 0.2, width: 0.2, angle: p.angle, color: "#FFFFFF", y: 0.043, layer: "mark" });
  }
  // Zebra crossings and stop lines at the signalled junctions (D-089).
  // Pure white, a shade brighter than the centre dashes, so the stripes read from the street as well as from above.
  for (const m of junctionMarks(junctions)) out.push({ ...m, color: "#FFFFFF", y: 0.043, layer: "mark" });
  const order = { soil: 0, walk: 1, kerb: 2, road: 3, mark: 4 } as const;
  return out.sort((p, q) => order[p.layer] - order[q.layer]);
}

/** The strips of the garden walks: each leg an edge strip and a paving strip, carried half a walk on past a bend so corners are square. */
export function doorPathStrips(paths: readonly DoorPath[]): Strip[] {
  const edges: Strip[] = [];
  const stones: Strip[] = [];
  for (const p of paths) {
    const n = p.points.length;
    for (let i = 1; i < n; i++) {
      const a = p.points[i - 1];
      const b = p.points[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.05) continue;
      const ux = (b.x - a.x) / len;
      const uz = (b.z - a.z) / len;
      // Past a bend at either end (not at the door, not at the street), so the two legs overlap in a square corner.
      const back = i > 1 ? p.width / 2 : 0;
      const on = i < n - 1 ? p.width / 2 : 0;
      const length = len + back + on;
      const mid = (len + on - back) / 2;
      const base = { x: a.x + ux * mid, z: a.z + uz * mid, length, angle: Math.atan2(ux, uz), layer: "walk" as const };
      edges.push({ ...base, width: p.width + 0.36, color: KERB, y: 0.028 });
      stones.push({ ...base, width: p.width, color: DOOR_PATH_COLOR, y: 0.029 });
    }
  }
  return [...edges, ...stones];
}

/** Cobbled streets along the layout's road segments, with footpaths, kerbs and lane markings, and turning circles at dead ends. */
export function Roads({ roads, junctions, circles, pads, doorPaths }: { roads: LayoutModel["roads"]; junctions?: readonly TownJunction[]; circles?: readonly TurningCircle[]; pads?: readonly ParkingPad[]; doorPaths?: readonly DoorPath[] }) {
  const material = useMemo(() => createCobbleMaterial(), []);
  const soilMaterial = useMemo(() => createSoilMaterial(), []);
  const soilDiscMaterial = useMemo(() => createSoilMaterial(true), []);
  const markMaterial = useMemo(() => new MeshToonMaterial({ gradientMap: toonGradient(), depthWrite: false, emissive: "#262626" }), []);
  const plane = useMemo(() => new PlaneGeometry(1, 1), []);
  const circle = useMemo(() => new CircleGeometry(0.5, 40), []);
  useEffect(
    () => () => {
      material.dispose();
      soilMaterial.dispose();
      soilDiscMaterial.dispose();
      markMaterial.dispose();
      plane.dispose();
      circle.dispose();
    },
    [material, soilMaterial, soilDiscMaterial, markMaterial, plane, circle],
  );
  const strips = useMemo(() => planStrips(joinedStreets(roads), junctions, circles, pads, doorPaths), [roads, junctions, circles, pads, doorPaths]);
  // One instanced mesh per layer and shape, drawn layer by layer (each layer's rectangles, then its discs), since nothing writes depth.
  const batches = useMemo(
    () =>
      LAYERS.flatMap((layer, li) =>
        [false, true].map((disc) => ({ key: `${layer}${disc ? "-disc" : ""}`, layer, disc, order: ROAD_ORDER - 1 + li * 0.2 + (disc ? 0.1 : 0), items: strips.filter((s) => s.layer === layer && !!s.disc === disc) })),
      ).filter((b) => b.items.length > 0),
    [strips],
  );
  if (batches.length === 0) return null;
  return (
    <>
      {batches.map((b) => (
        <StripBatch key={`${b.key}${b.items.length}`} items={b.items} geometry={b.disc ? circle : plane} material={b.layer === "soil" ? (b.disc ? soilDiscMaterial : soilMaterial) : b.layer === "mark" ? markMaterial : material} order={b.order} />
      ))}
    </>
  );
}

function StripBatch({ items, geometry, material, order }: { items: readonly Strip[]; geometry: PlaneGeometry | CircleGeometry; material: MeshToonMaterial; order: number }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const target = ref.current;
    if (!target) return;
    const dummy = new Object3D();
    const color = new Color();
    items.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      // Plane lies in xy; rotate it flat, then spin about the vertical axis.
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.rotateOnWorldAxis(Y_AXIS, s.angle);
      dummy.scale.set(s.width, s.length, 1);
      dummy.updateMatrix();
      target.setMatrixAt(i, dummy.matrix);
      target.setColorAt(i, color.set(s.color));
    });
    target.instanceMatrix.needsUpdate = true;
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
  }, [items]);
  return <instancedMesh ref={ref} args={[geometry, material, items.length]} receiveShadow frustumCulled={false} renderOrder={order} raycast={() => null} />;
}
