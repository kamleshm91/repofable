"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { Color, InstancedMesh, Object3D } from "three";
import { useWorldStore } from "@/store/world";
import type { LotLayout } from "@/types";
import { GROUND_COLOR } from "./districtColors";
import { ARCHETYPES, groupLotsByArchetype, lotTransform } from "./instances";
import { isInFocus } from "./navigation";
import type { TownEntry } from "./townIndex";

const FADE = new Color(GROUND_COLOR);
const FADE_AMOUNT = 0.8;
/** Pointer travel (px) above which a press-and-release was a drag, not a click. */
const CLICK_SLOP = 5;

function ArchetypeMesh({ lots }: { lots: LotLayout[] }) {
  const ref = useRef<InstancedMesh>(null);
  const nav = useWorldStore((s) => s.nav);
  const focus = useWorldStore((s) => s.focus);
  const lastHover = useRef<string | null>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new Object3D();
    const color = new Color();
    lots.forEach((lot, i) => {
      const t = lotTransform(lot);
      dummy.position.set(...t.position);
      dummy.rotation.set(0, t.rotationY, 0);
      dummy.scale.set(...t.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.set(lot.style.wallColor);
      // Buildings outside the focus fade toward the street color instead of disappearing, so the town keeps its shape.
      if (nav && !isInFocus(nav, focus, lot.fileId)) color.lerp(FADE, FADE_AMOUNT);
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [lots, nav, focus]);

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.instanceId === undefined) return;
    e.stopPropagation();
    const lot = lots[e.instanceId];
    if (!lot) return;
    lastHover.current = lot.fileId;
    useWorldStore.getState().setHover(lot.fileId, e.nativeEvent.clientX, e.nativeEvent.clientY);
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId === undefined || e.delta > CLICK_SLOP) return;
    e.stopPropagation();
    const lot = lots[e.instanceId];
    if (lot) useWorldStore.getState().focusOn({ kind: "building", id: lot.fileId });
  };
  const onOut = () => {
    useWorldStore.getState().clearHoverIf(lastHover.current);
    lastHover.current = null;
  };

  if (lots.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, lots.length]}
      castShadow
      frustumCulled={false}
      onPointerMove={onMove}
      onClick={onClick}
      onPointerOut={onOut}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial />
    </instancedMesh>
  );
}

/** One InstancedMesh per archetype: nine draw calls for the whole town. */
export function Buildings({ lots }: { lots: readonly LotLayout[] }) {
  const groups = useMemo(() => groupLotsByArchetype(lots), [lots]);
  // A new town must not keep the previous hover.
  useEffect(() => () => useWorldStore.getState().clearHoverIf(null), [lots]);
  return (
    <group>
      {ARCHETYPES.map((a) => (
        <ArchetypeMesh key={a} lots={groups[a]} />
      ))}
    </group>
  );
}

export function HoverHighlight({ entries }: { entries: Map<string, TownEntry> }) {
  const hoverId = useWorldStore((s) => s.hoverId);
  const lot = hoverId ? entries.get(hoverId)?.lot : undefined;
  if (!lot) return null;
  return (
    <mesh
      position={[lot.x, lot.height / 2, lot.z]}
      rotation-y={lot.rotationY}
      scale={[lot.width * 1.04, lot.height * 1.04, lot.length * 1.04]}
      renderOrder={10}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#ffd54a" transparent opacity={0.45} depthWrite={false} />
    </mesh>
  );
}

/** A soft white box around the building the camera is focused on. */
export function FocusMarker({ entries }: { entries: Map<string, TownEntry> }) {
  const focus = useWorldStore((s) => s.focus);
  const lot = focus.kind === "building" ? entries.get(focus.id)?.lot : undefined;
  if (!lot) return null;
  return (
    <mesh position={[lot.x, lot.height / 2, lot.z]} rotation-y={lot.rotationY} scale={[lot.width * 1.06, lot.height * 1.06, lot.length * 1.06]} renderOrder={9}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.3} depthWrite={false} />
    </mesh>
  );
}
