"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { useFrame, useThree } from "@react-three/fiber";
import { BufferGeometry, Color, InstancedMesh, Material, MeshToonMaterial, Object3D } from "three";
import { toonGradient } from "./materials";
import { useWorldStore } from "@/store/world";
import type { LotLayout } from "@/types";
import { appearanceOf } from "./appearance";
import { GROUND_COLOR } from "./districtColors";
import { facadeFor, selectNear } from "./facade";
import { lotsInTheWay } from "./interiorLayout";
import { useKit } from "./kit";
import { createKitMaterial } from "./materials";
import { isInFocus } from "./navigation";
import { PALETTE } from "./palette";
import { hour } from "./daynight";
import { groupByPiece, piecesForLot, type PieceInstance, type PieceName } from "./pieces";
import { QUALITY_SETTINGS } from "./quality";
import type { TownEntry } from "./townIndex";

const NONE: ReadonlySet<string> = new Set();
const FADE = new Color(GROUND_COLOR);
const FADE_AMOUNT = 0.8;
/** Pointer travel (px) above which a press-and-release was a drag, not a click. */
const CLICK_SLOP = 5;

/** Which lots are fully visible under the current focus, and which are hidden (the entered one, and those in the way of its interior). */
function useVisibility(lots: readonly LotLayout[]) {
  const nav = useWorldStore((s) => s.nav);
  const focus = useWorldStore((s) => s.focus);
  const interior = useWorldStore((s) => s.interior);
  const hidden = useMemo(() => {
    const entered = interior ? nav?.lots.get(interior.fileId) : undefined;
    if (!interior || !entered) return NONE;
    return new Set([entered.fileId, ...lotsInTheWay(interior, entered, lots)]);
  }, [interior, nav, lots]);
  const lit = useMemo(() => lots.map((lot) => !nav || isInFocus(nav, focus, lot.fileId)), [lots, nav, focus]);
  return { hidden, lit };
}

interface PieceMeshProps {
  geometry: BufferGeometry;
  material: Material;
  instances: PieceInstance[];
  lots: readonly LotLayout[];
  hidden: ReadonlySet<string>;
  lit: boolean[];
  interactive?: boolean;
}

/** One draw call for every instance of one kit piece. */
function PieceMesh({ geometry, material, instances, lots, hidden, lit, interactive }: PieceMeshProps) {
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
      if (!lit[inst.lot]) color.lerp(FADE, FADE_AMOUNT);
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [instances, lots, hidden, lit]);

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
      castShadow
      receiveShadow
      frustumCulled={false}
      {...(interactive ? { onPointerMove: onMove, onClick, onPointerOut: onOut } : {})}
    />
  );
}

const FALLBACK = { kind: "file", language: null, ext: "" } as const;

/**
 * The whole town's buildings from the kit: one InstancedMesh per piece type, so the aerial view costs
 * about a dozen draw calls however many files there are. Only the bodies react to the pointer.
 */
export function Buildings({ lots, entries }: { lots: readonly LotLayout[]; entries: Map<string, TownEntry> }) {
  const kit = useKit();
  const material = useMemo(() => createKitMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);
  const groups = useMemo(() => {
    const all = lots.flatMap((lot, i) => piecesForLot(lot, i, appearanceOf(entries.get(lot.fileId) ?? FALLBACK, lot)));
    return groupByPiece(all);
  }, [lots, entries]);
  const { hidden, lit } = useVisibility(lots);
  // A new town must not keep the previous hover.
  useEffect(() => () => useWorldStore.getState().clearHoverIf(null), [lots]);

  return (
    <group>
      {[...groups.entries()].map(([name, instances]) => (
        <PieceMesh key={name} geometry={kit[name as PieceName]} material={material} instances={instances} lots={lots} hidden={hidden} lit={lit} interactive={name === "body"} />
      ))}
      <NearDetails lots={lots} material={material} hidden={hidden} />
    </group>
  );
}

const WINDOW_CAP = 12_000;
const DOOR_CAP = 600;
/** Detail appears once the camera is within this distance of what it looks at (windows are about 1 unit wide). */
const NEAR_MAX_CAMERA_DISTANCE = 260;
const REBUILD_EVERY_MS = 200;
const MOVE_THRESHOLD = 3;

/**
 * Windows and doors, only for buildings near the camera target and only while the camera is close:
 * detail appears with zoom (art-direction rule 3), and the aerial view stays cheap. The two meshes are
 * allocated once at their caps and rewritten in place; nothing here re-renders React.
 */
function NearDetails({ lots, material, hidden }: { lots: readonly LotLayout[]; material: Material; hidden: ReadonlySet<string> }) {
  const kit = useKit();
  // Windows have their own material so they can glow at night without lighting the rest of the kit.
  const windowMaterial = useMemo(() => new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient(), emissive: "#FFD98A", emissiveIntensity: 0 }), []);
  useEffect(() => () => windowMaterial.dispose(), [windowMaterial]);
  const windows = useRef<InstancedMesh>(null);
  const doors = useRef<InstancedMesh>(null);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target: { x: number; z: number } } | null;
  const last = useRef({ x: Infinity, z: Infinity, at: 0, key: "" });
  const nearDetail = useWorldStore((s) => QUALITY_SETTINGS[s.quality].nearDetail);
  const focus = useWorldStore((s) => s.focus);
  const nav = useWorldStore((s) => s.nav);

  useFrame(() => {
    const w = windows.current;
    if (w) (w.material as MeshToonMaterial).emissiveIntensity = hour.look.windowGlow;
    const d = doors.current;
    if (!w || !d || !controls) return;
    const now = performance.now();
    const { x, z } = controls.target;
    const distance = Math.hypot(camera.position.x - x, camera.position.y, camera.position.z - z);
    const active = nearDetail && distance <= NEAR_MAX_CAMERA_DISTANCE;
    // Anything that changes what should be drawn (focus, hidden set, tier) changes this key.
    const key = `${active}|${hidden.size}|${focus.kind}:${"id" in focus ? focus.id : ""}`;
    const moved = Math.hypot(x - last.current.x, z - last.current.z) > MOVE_THRESHOLD;
    if (!moved && key === last.current.key) return;
    if (now - last.current.at < REBUILD_EVERY_MS) return;
    last.current = { x, z, at: now, key };

    if (!active) {
      w.count = 0;
      d.count = 0;
      if (new URLSearchParams(window.location.search).get("debug") === "1") (window as unknown as { __near?: unknown }).__near = { windows: 0, doors: 0, lots: 0, distance };
      return;
    }
    const wanted = (lot: LotLayout) => !hidden.has(lot.fileId) && (!nav || isInFocus(nav, focus, lot.fileId));
    // The detailed area grows with the view, so its edge is not visible, and stays capped by the instance limits.
    const radius = Math.min(140, Math.max(50, distance * 0.55));
    const near = selectNear(lots, { x, z }, radius, wanted, 500);
    const dummy = new Object3D();
    const glow = new Color(PALETTE.windowGlow);
    const white = new Color("#ffffff");
    let wi = 0;
    let di = 0;
    for (const lot of near) {
      for (const item of facadeFor(lot)) {
        const mesh = item.kind === "window" ? w : d;
        const index = item.kind === "window" ? wi : di;
        if (index >= (item.kind === "window" ? WINDOW_CAP : DOOR_CAP)) continue;
        dummy.position.set(...item.position);
        dummy.rotation.set(0, item.rotationY, 0);
        dummy.scale.set(...item.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
        mesh.setColorAt(index, item.kind === "window" ? glow : white);
        if (item.kind === "window") wi++;
        else di++;
      }
    }
    w.count = wi;
    d.count = di;
    // ?debug=1 only, so a test can see how much near detail is drawn.
    if (new URLSearchParams(window.location.search).get("debug") === "1") (window as unknown as { __near?: unknown }).__near = { windows: wi, doors: di, lots: near.length };
    for (const mesh of [w, d]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <>
      <instancedMesh ref={windows} args={[kit.window, windowMaterial, WINDOW_CAP]} count={0} frustumCulled={false} receiveShadow />
      <instancedMesh ref={doors} args={[kit.door, material, DOOR_CAP]} count={0} frustumCulled={false} receiveShadow />
    </>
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
