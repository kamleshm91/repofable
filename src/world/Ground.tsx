"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { useWorldStore } from "@/store/world";
import { BufferGeometry, CanvasTexture, Color, ExtrudeGeometry, MeshToonMaterial, Float32BufferAttribute, InstancedMesh, Object3D, SRGBColorSpace, Shape, ShapeGeometry } from "three";
import type { LayoutModel } from "@/types";
import { BEACH_COLOR, GROUND_COLOR, PLAZA_COLOR, districtColor, mixHex } from "./districtColors";
import { plazaRadius } from "./decor";
import { planIsland, type IslandPlan } from "./island";
import { PALETTE } from "./palette";
import { toonGradient } from "./materials";
import { paintGround } from "./groundPaint";
import { planLabels } from "./labels";
import { deepestDistrictAt, isDistrictInFocus, nextDistrictToward } from "./navigation";

// Flat layers are drawn in a fixed order with depth writes off, so they never z-fight at any zoom.
const GROUND_ORDER = -300;
const DISTRICT_ORDER = -200;
const LABEL_ORDER = -100;

/** Thickness of a district slab and how far the street base lies below the grass tops. */
const SLAB_THICKNESS = 0.2;
const SHALLOW_COLOR = mixHex(PALETTE.water[0], "#FFFFFF", 0.45);
const CORNER = 0.035;

let slab: BufferGeometry | null = null;

/**
 * A unit slab with rounded corners: top at y=0, sinking to y=-1, scaled per district. The sides are baked a
 * little darker than the top (the instance color multiplies it), so each tile reads as a raised grass block.
 */
function slabGeometry(): BufferGeometry {
  if (slab) return slab;
  const r = CORNER;
  const h = 0.5;
  const shape = new Shape();
  shape.moveTo(-h + r, -h);
  shape.lineTo(h - r, -h);
  shape.quadraticCurveTo(h, -h, h, -h + r);
  shape.lineTo(h, h - r);
  shape.quadraticCurveTo(h, h, h - r, h);
  shape.lineTo(-h + r, h);
  shape.quadraticCurveTo(-h, h, -h, h - r);
  shape.lineTo(-h, -h + r);
  shape.quadraticCurveTo(-h, -h, -h + r, -h);
  const geometry = new ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 2 });
  geometry.rotateX(-Math.PI / 2); // extrusion now runs up the y axis
  geometry.translate(0, -1, 0);
  const normals = geometry.getAttribute("normal");
  const colors = new Float32Array(normals.count * 3);
  for (let i = 0; i < normals.count; i++) {
    // Sides are not darkened: nested folders stack tiles on tiles, and dark side walls drew thin outlines across the lawns.
    const shade = normals.getY(i) > 0.5 ? 1 : 0.97;
    colors.set([shade, shade, shade], i * 3);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  slab = geometry;
  return geometry;
}

const ISLAND_TOP = -0.06; // just under the district tiles (y 0.01), so flat layers never z-fight with it
const ISLAND_BODY = 3;
const RIM = 1; // rounded bevel around the top edge, drawn in sand like a beach
const WATER_Y = -1.4;
const SHORE_WIDTH = 6;
/** The sandy beach along the shore (D-118), inside the island's edge: the strip beyond the ring road's verge where the bananas grow. */
export const BEACH_BAND = 4.5;

function roundedRect(width: number, depth: number, radius: number): Shape {
  const hw = width / 2;
  const hd = depth / 2;
  const r = Math.min(radius, hw, hd);
  const shape = new Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.absarc(hw - r, -hd + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(hw, hd - r);
  shape.absarc(hw - r, hd - r, r, 0, Math.PI / 2, false);
  shape.lineTo(-hw + r, hd);
  shape.absarc(-hw + r, hd - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-hw, -hd + r);
  shape.absarc(-hw + r, -hd + r, r, Math.PI, Math.PI * 1.5, false);
  return shape;
}

/**
 * The beach (D-118): a flat strip of sand just inside the island's edge, BEACH_BAND wide. Built as one strip of quads between the edge's
 * rounded rectangle and an inset copy whose corner arcs share its centres, so it is exact at any island size (a shape with a hole
 * triangulated badly on the largest islands).
 */
function beachGeometry(plan: IslandPlan): BufferGeometry {
  const hw = plan.width / 2 - RIM;
  const hd = plan.depth / 2 - RIM;
  const r = Math.max(BEACH_BAND + 0.5, Math.min(plan.radius - RIM, hw, hd));
  const pos: number[] = [];
  const corners = [
    { cx: hw - r, cz: hd - r, a0: 0 },
    { cx: -(hw - r), cz: hd - r, a0: Math.PI / 2 },
    { cx: -(hw - r), cz: -(hd - r), a0: Math.PI },
    { cx: hw - r, cz: -(hd - r), a0: Math.PI * 1.5 },
  ];
  const ring: Array<{ ox: number; oz: number; ix: number; iz: number }> = [];
  const SEG = 16;
  for (const c of corners)
    for (let k = 0; k <= SEG; k++) {
      const a = c.a0 + (k / SEG) * (Math.PI / 2);
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      ring.push({ ox: c.cx + dx * r, oz: c.cz + dz * r, ix: c.cx + dx * (r - BEACH_BAND), iz: c.cz + dz * (r - BEACH_BAND) });
    }
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    // Two triangles, wound to face up.
    pos.push(a.ix, 0, a.iz, b.ox, 0, b.oz, a.ox, 0, a.oz, a.ix, 0, a.iz, b.ix, 0, b.iz, b.ox, 0, b.oz);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** The island: grass on top (material 0) and a sandy rounded rim and sides (material 1). */
function islandGeometry(plan: IslandPlan): BufferGeometry {
  // The bevel grows the outline by RIM, so the profile is inset by it.
  const shape = roundedRect(plan.width - 2 * RIM, plan.depth - 2 * RIM, plan.radius - RIM);
  const geometry = new ExtrudeGeometry(shape, {
    depth: ISLAND_BODY,
    bevelEnabled: true,
    bevelThickness: RIM,
    bevelSize: RIM,
    bevelSegments: 4,
    curveSegments: 16,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, ISLAND_TOP - (ISLAND_BODY + RIM), 0);
  return geometry;
}

export function GroundPlane({ bounds, maxDistance }: { bounds: LayoutModel["bounds"]; maxDistance: number }) {
  const plan = useMemo(() => planIsland(bounds, maxDistance), [bounds, maxDistance]);
  const island = useMemo(() => islandGeometry(plan), [plan]);
  const beach = useMemo(() => beachGeometry(plan), [plan]);
  const shore = useMemo(() => {
    const g = new ShapeGeometry(roundedRect(plan.width + 2 * SHORE_WIDTH, plan.depth + 2 * SHORE_WIDTH, plan.radius + SHORE_WIDTH), 16);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [plan]);
  // The island top is the grass seen between districts and beyond the town: same painted look, not a flat neon plane.
  const islandTop = useMemo(() => paintGround(new MeshToonMaterial({ gradientMap: toonGradient(), color: GROUND_COLOR, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })), []);
  useLayoutEffect(
    () => () => {
      islandTop.dispose();
      island.dispose();
      shore.dispose();
      beach.dispose();
    },
    [island, shore, islandTop, beach],
  );
  return (
    <group>
      {/* Water to the horizon: fog turns it into the sky's horizon color, so there is no hard edge. */}
      <mesh rotation-x={-Math.PI / 2} position={[0, WATER_Y, 0]} renderOrder={GROUND_ORDER - 30}>
        <planeGeometry args={[plan.waterHalf * 2, plan.waterHalf * 2]} />
        <meshToonMaterial gradientMap={toonGradient()} color={PALETTE.water[0]} />
      </mesh>
      {/* Pale shallow water around the shore. */}
      <mesh geometry={shore} position={[0, WATER_Y + 0.3, 0]} renderOrder={GROUND_ORDER - 20}>
        <meshToonMaterial gradientMap={toonGradient()} color={SHALLOW_COLOR} />
      </mesh>
      <mesh geometry={island} receiveShadow renderOrder={GROUND_ORDER - 10}>
        {/* Pushed back a little so the flat layers on top of it never flicker at a distance. */}
        <primitive object={islandTop} attach="material-0" />
        <meshToonMaterial attach="material-1" gradientMap={toonGradient()} color={BEACH_COLOR} />
      </mesh>
      <mesh geometry={beach} position={[0, ISLAND_TOP + 0.02, 0]} receiveShadow renderOrder={GROUND_ORDER - 9}>
        <meshToonMaterial gradientMap={toonGradient()} color={BEACH_COLOR} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
      </mesh>
    </group>
  );
}

/** All district tiles in one InstancedMesh. Parents are drawn before children so nesting reads correctly. */
export function Districts({ districts, interactive = true }: { districts: LayoutModel["districts"]; interactive?: boolean }) {
  const ref = useRef<InstancedMesh>(null);
  const groundMaterial = useMemo(() => paintGround(new MeshToonMaterial({ gradientMap: toonGradient(), vertexColors: true, depthWrite: false })), []);
  useLayoutEffect(() => () => groundMaterial.dispose(), [groundMaterial]);
  const nav = useWorldStore((s) => s.nav);
  const focus = useWorldStore((s) => s.focus);
  const sorted = useMemo(
    () => [...districts].sort((a, b) => a.level - b.level || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
    [districts],
  );

  // A folder that holds other folders is a sandy yard: its sub-folders stand on it as grass blocks, and the sand shows as paths between them.
  const parents = useMemo(() => {
    const set = new Set<string>();
    for (const d of districts) if (d.level > 0) set.add(d.path.includes("/") ? d.path.slice(0, d.path.lastIndexOf("/")) : "");
    return set;
  }, [districts]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new Object3D();
    const color = new Color();
    sorted.forEach((d, i) => {
      dummy.position.set(d.x, 0.01, d.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(d.width, SLAB_THICKNESS, d.length);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      // Walk mode: one continuous lawn. Per-folder tints made nested folders read as overlapping patches (the painted shader supplies the variation).
      color.set(interactive ? districtColor(d, parents.has(d.path)) : GROUND_COLOR);
      if (nav && !isDistrictInFocus(nav, focus, d.folderId)) color.lerp(FADE, 0.75);
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [sorted, parents, nav, focus, interactive]);

  // Clicks on bare ground pick a district by position, because tiles overlap (a parent's rectangle holds its children).
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5 || !nav) return;
    e.stopPropagation();
    const store = useWorldStore.getState();
    const next = nextDistrictToward(nav, store.focus, e.point.x, e.point.z);
    if (next) store.focusOn(next);
  };
  const onDoubleClick = (e: ThreeEvent<MouseEvent>) => {
    if (!nav) return;
    e.stopPropagation();
    const deepest = deepestDistrictAt(nav, e.point.x, e.point.z);
    if (deepest) useWorldStore.getState().focusOn(deepest);
  };

  if (sorted.length === 0) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, sorted.length]} receiveShadow renderOrder={DISTRICT_ORDER} frustumCulled={false} {...(interactive ? { onClick, onDoubleClick } : { raycast: () => null })}>
      <primitive object={slabGeometry()} attach="geometry" />
      <primitive object={groundMaterial} attach="material" />
    </instancedMesh>
  );
}

export function Plaza({ layout }: { layout: LayoutModel }) {
  const square = layout.landmarks.find((l) => l.kind === "square");
  const radius = useMemo(() => plazaRadius(layout), [layout]);
  if (!square) return null;
  return (
    <mesh position={[square.x, 0.02, square.z]} rotation-x={-Math.PI / 2} receiveShadow renderOrder={DISTRICT_ORDER + 65}>
      <circleGeometry args={[radius, 48]} />
      <meshToonMaterial gradientMap={toonGradient()} color={PLAZA_COLOR} depthWrite={false} transparent opacity={1} />
    </mesh>
  );
}

const FADE = new Color(GROUND_COLOR);

const TEXTURE_HEIGHT = 64;

export function labelTexture(text: string, aspect: number): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.height = TEXTURE_HEIGHT;
  canvas.width = Math.max(64, Math.min(2048, Math.round(TEXTURE_HEIGHT * aspect)));
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.font = `700 ${TEXTURE_HEIGHT * 0.7}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.strokeStyle = "rgba(40,55,35,0.75)";
    ctx.lineWidth = TEXTURE_HEIGHT * 0.1;
    ctx.lineJoin = "round";
    const maxWidth = canvas.width * 0.96;
    ctx.strokeText(text, canvas.width / 2, TEXTURE_HEIGHT / 2, maxWidth);
    ctx.fillText(text, canvas.width / 2, TEXTURE_HEIGHT / 2, maxWidth);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function Label({ plan }: { plan: ReturnType<typeof planLabels>[number] }) {
  const texture = useMemo(() => labelTexture(plan.text, plan.width / plan.height), [plan]);
  useLayoutEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={[plan.x, 0.04, plan.z]} rotation-x={-Math.PI / 2} renderOrder={LABEL_ORDER}>
      <planeGeometry args={[plan.width, plan.height]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** Text is painted flat on the ground (canvas textures) so the scene needs no font downloads. */
export function DistrictLabels({ districts }: { districts: LayoutModel["districts"] }) {
  const plans = useMemo(() => planLabels(districts), [districts]);
  return (
    <group>
      {plans.map((p) => (
        <Label key={p.folderId} plan={p} />
      ))}
    </group>
  );
}
