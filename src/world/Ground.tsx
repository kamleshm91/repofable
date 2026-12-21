"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { useWorldStore } from "@/store/world";
import { CanvasTexture, Color, InstancedMesh, Object3D, SRGBColorSpace } from "three";
import { PLAZA_MIN_RADIUS } from "@/lib/layout";
import type { LayoutModel } from "@/types";
import { GROUND_COLOR, OUTSKIRTS_COLOR, PLAZA_COLOR, districtColor } from "./districtColors";
import { toonGradient } from "./materials";
import { planLabels } from "./labels";
import { deepestDistrictAt, isDistrictInFocus, nextDistrictToward } from "./navigation";

// Flat layers are drawn in a fixed order with depth writes off, so they never z-fight at any zoom.
const GROUND_ORDER = -300;
const DISTRICT_ORDER = -200;
const LABEL_ORDER = -100;

export function GroundPlane({ bounds }: { bounds: LayoutModel["bounds"] }) {
  const outer = Math.max(bounds.width, bounds.depth) * 8;
  const margin = 14;
  return (
    <group>
      {/* Open grass to the horizon, then a stone base under the whole town that shows as streets between districts. */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow renderOrder={GROUND_ORDER - 10}>
        <planeGeometry args={[outer, outer]} />
        <meshToonMaterial gradientMap={toonGradient()} color={OUTSKIRTS_COLOR} depthWrite={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.005, 0]} receiveShadow renderOrder={GROUND_ORDER}>
        <planeGeometry args={[bounds.width + margin * 2, bounds.depth + margin * 2]} />
        <meshToonMaterial gradientMap={toonGradient()} color={GROUND_COLOR} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** All district tiles in one InstancedMesh. Parents are drawn before children so nesting reads correctly. */
export function Districts({ districts }: { districts: LayoutModel["districts"] }) {
  const ref = useRef<InstancedMesh>(null);
  const nav = useWorldStore((s) => s.nav);
  const focus = useWorldStore((s) => s.focus);
  const sorted = useMemo(
    () => [...districts].sort((a, b) => a.level - b.level || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
    [districts],
  );

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new Object3D();
    const color = new Color();
    sorted.forEach((d, i) => {
      dummy.position.set(d.x, 0.01, d.z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(d.width, d.length, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.set(districtColor(d));
      if (nav && !isDistrictInFocus(nav, focus, d.folderId)) color.lerp(FADE, 0.75);
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [sorted, nav, focus]);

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
    <instancedMesh ref={ref} args={[undefined, undefined, sorted.length]} receiveShadow renderOrder={DISTRICT_ORDER} frustumCulled={false} onClick={onClick} onDoubleClick={onDoubleClick}>
      <planeGeometry args={[1, 1]} />
      <meshToonMaterial gradientMap={toonGradient()} depthWrite={false} />
    </instancedMesh>
  );
}

export function Plaza({ landmarks }: { landmarks: LayoutModel["landmarks"] }) {
  const square = landmarks.find((l) => l.kind === "square");
  if (!square) return null;
  return (
    <mesh position={[square.x, 0.02, square.z]} rotation-x={-Math.PI / 2} receiveShadow renderOrder={DISTRICT_ORDER + 50}>
      <circleGeometry args={[PLAZA_MIN_RADIUS, 48]} />
      <meshToonMaterial gradientMap={toonGradient()} color={PLAZA_COLOR} depthWrite={false} />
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
