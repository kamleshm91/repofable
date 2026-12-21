"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { BoxGeometry, BufferGeometry, Color, InstancedMesh, Material, Object3D } from "three";
import { useWorldStore } from "@/store/world";
import type { LotLayout } from "@/types";
import { GROUND_COLOR } from "./districtColors";
import { lotsInTheWay } from "./interiorLayout";
import { createToonMaterial } from "./materials";
import type { PieceInstance } from "./pieces";
import { fileOf, isInFocus } from "./navigation";
import type { TownEntry } from "./townIndex";

const NONE: ReadonlySet<string> = new Set();
export const FADE = new Color(GROUND_COLOR);
export const FADE_AMOUNT = 0.8;
export const LINK_OUT = 1;
export const LINK_IN = 2;
export const OUT_TINT = new Color("#2F7FE0");
export const IN_TINT = new Color("#F28A1E");
export const BOTH_TINT = new Color("#9B59D0");
/** Pointer travel (px) above which a press-and-release was a drag, not a click. */
const CLICK_SLOP = 5;

/** Which lots are fully visible under the current focus, and which are hidden (the entered one, and those in the way of its interior). */
export function useVisibility(lots: readonly LotLayout[]) {
  const nav = useWorldStore((s) => s.nav);
  const focus = useWorldStore((s) => s.focus);
  const interior = useWorldStore((s) => s.interior);
  const hidden = useMemo(() => {
    const entered = interior ? nav?.lots.get(interior.fileId) : undefined;
    if (!interior || !entered) return NONE;
    return new Set([entered.fileId, ...lotsInTheWay(interior, entered, lots)]);
  }, [interior, nav, lots]);
  const lit = useMemo(() => lots.map((lot) => !nav || isInFocus(nav, focus, lot.fileId)), [lots, nav, focus]);
  const nearHidden = hidden;
  // Dependency highlight: with a file selected, the files it imports and the files that import it stand out.
  const deps = useWorldStore((s) => s.deps);
  const selectedFile = fileOf(focus);
  const links = useMemo(() => {
    if (!deps || !selectedFile) return null;
    const mine = deps.links.get(selectedFile);
    const kinds = new Uint8Array(lots.length);
    const byId = new Map(lots.map((lot, i) => [lot.fileId, i] as const));
    const mark = (ids: readonly string[] | undefined, bit: number) => ids?.forEach((id) => { const i = byId.get(id); if (i !== undefined) kinds[i] |= bit; });
    mark(mine?.out, LINK_OUT);
    mark(mine?.in, LINK_IN);
    return kinds;
  }, [deps, selectedFile, lots]);
  return { hidden, lit, nearHidden, links };
}

interface PieceMeshProps {
  geometry: BufferGeometry;
  material: Material;
  instances: PieceInstance[];
  lots: readonly LotLayout[];
  hidden: ReadonlySet<string>;
  lit: boolean[];
  links: Uint8Array | null;
  interactive?: boolean;
  /** Invisible stand-in used only for pointer picking: no shadows. */
  ghost?: boolean;
}

/** One draw call for every instance of one kit piece. */
export function PieceMesh({ geometry, material, instances, lots, hidden, lit, links, interactive, ghost }: PieceMeshProps) {
  const ref = useRef<InstancedMesh>(null);
  const lastHover = useRef<string | null>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new Object3D();
    const color = new Color();
    instances.forEach((inst, i) => {
      dummy.position.set(...inst.position);
      dummy.rotation.set(0, inst.rotationY, 0);
      // A hidden building shrinks to nothing: it can be neither seen nor hit.
      if (hidden.has(lots[inst.lot].fileId)) dummy.scale.set(0, 0, 0);
      else dummy.scale.set(...inst.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.set(inst.color);
      // Buildings outside the focus fade toward the street color instead of vanishing, so the town keeps its shape.
      const link = links ? links[inst.lot] : 0;
      if (link) {
        // Connected houses keep their look but lean toward blue (imports) or orange (imported by), or violet for both.
        color.lerp(link === LINK_OUT ? OUT_TINT : link === LINK_IN ? IN_TINT : BOTH_TINT, inst.piece === "body" ? 0.35 : 0.5);
      } else if (!lit[inst.lot]) color.lerp(FADE, FADE_AMOUNT);
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [instances, lots, hidden, lit, links]);

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.instanceId === undefined) return;
    e.stopPropagation();
    const lot = lots[instances[e.instanceId].lot];
    lastHover.current = lot.fileId;
    useWorldStore.getState().setHover(lot.fileId, e.nativeEvent.clientX, e.nativeEvent.clientY);
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId === undefined || e.delta > CLICK_SLOP) return;
    e.stopPropagation();
    useWorldStore.getState().focusOn({ kind: "building", id: lots[instances[e.instanceId].lot].fileId });
  };
  const onOut = () => {
    useWorldStore.getState().clearHoverIf(lastHover.current);
    lastHover.current = null;
  };

  if (instances.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, instances.length]}
      castShadow={!ghost}
      receiveShadow={!ghost}
      frustumCulled={false}
      {...(interactive ? { onPointerMove: onMove, onClick, onPointerOut: onOut } : {})}
    />
  );
}

const GREY_WALL = "#c9c9c9";
const GREY_ROOF = "#8a8a8a";

/**
 * The plain fallback (`?models=box`): one grey box per lot, with a flatter box on top for the roof, in two draw calls.
 * It needs no GLB, so it is the way to check the town if the kit fails or a device is too weak for it. Same hover, click and fade behaviour.
 */
export function Buildings({ lots }: { lots: readonly LotLayout[] }) {
  const box = useMemo(() => new BoxGeometry(1, 1, 1), []);
  const material = useMemo(() => createToonMaterial(), []);
  useEffect(
    () => () => {
      box.dispose();
      material.dispose();
    },
    [box, material],
  );
  const { bodies, roofs } = useMemo(() => {
    const bodies: PieceInstance[] = [];
    const roofs: PieceInstance[] = [];
    lots.forEach((lot, i) => {
      bodies.push({ piece: "body", lot: i, position: [lot.x, lot.height / 2, lot.z], rotationY: lot.rotationY, scale: [lot.width, lot.height, lot.length], color: GREY_WALL });
      const rh = Math.min(lot.width, lot.length) * 0.25;
      roofs.push({ piece: "roof_flat", lot: i, position: [lot.x, lot.height + rh / 2, lot.z], rotationY: lot.rotationY, scale: [lot.width * 1.04, rh, lot.length * 1.04], color: GREY_ROOF });
    });
    return { bodies, roofs };
  }, [lots]);
  const { hidden, lit, links } = useVisibility(lots);
  useEffect(() => () => useWorldStore.getState().clearHoverIf(null), [lots]);
  return (
    <group>
      <PieceMesh geometry={box} material={material} instances={bodies} lots={lots} hidden={hidden} lit={lit} links={links} interactive />
      <PieceMesh geometry={box} material={material} instances={roofs} lots={lots} hidden={hidden} lit={lit} links={links} />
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
  const interior = useWorldStore((s) => s.interior);
  // Once the interior is open the outside box is hidden, so there is nothing to outline.
  const lot = focus.kind === "building" && !interior ? entries.get(focus.id)?.lot : undefined;
  if (!lot) return null;
  return (
    <mesh position={[lot.x, lot.height / 2, lot.z]} rotation-y={lot.rotationY} scale={[lot.width * 1.06, lot.height * 1.06, lot.length * 1.06]} renderOrder={9}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.3} depthWrite={false} />
    </mesh>
  );
}
