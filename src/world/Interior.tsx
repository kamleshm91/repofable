"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { Color, InstancedMesh, Object3D } from "three";
import { useInspection } from "@/lib/code/useInspection";
import { useWorldStore } from "@/store/world";
import type { RepoModel } from "@/types";
import { toonGradient } from "./materials";
import { labelTexture } from "./Ground";
import { ROOM_HEIGHT, SLAB, buildParts, layoutInterior, type InteriorLayout, type RoomLayout } from "./interiorLayout";
import { fileOf } from "./navigation";
import type { TownEntry } from "./townIndex";

const CLICK_SLOP = 5;
/** Beyond this many rooms, name labels would be too many textures; hover and the panel still name every room. */
const MAX_ROOM_LABELS = 40;

/** Mounts the interior of the entered building only. Everything below is disposed when the user leaves. */
export function Interior({ repo, entries }: { repo: RepoModel; entries: Map<string, TownEntry> }) {
  const focus = useWorldStore((s) => s.focus);
  const fileId = fileOf(focus);
  const entry = fileId ? entries.get(fileId) : undefined;
  if (!entry || entry.kind !== "file") return null;
  return <Entered key={entry.id} repo={repo} entry={entry} />;
}

function Entered({ repo, entry }: { repo: RepoModel; entry: TownEntry }) {
  const { state } = useInspection({ repoId: repo.id, id: entry.id, path: entry.path, language: entry.language ?? "other" });
  const layout = useMemo(
    () => (state.status === "ready" ? layoutInterior(entry.id, state.inspection.parse.symbols, state.inspection.parse.lineCount) : null),
    [state, entry.id],
  );

  // Publish the layout so the camera, the town and the tooltip can use it; withdraw it on exit.
  useEffect(() => {
    if (!layout) return;
    useWorldStore.getState().setInterior(layout);
    return () => useWorldStore.getState().setInterior(null);
  }, [layout]);

  if (!layout) return null;
  return <InteriorScene layout={layout} entry={entry} />;
}

function InteriorScene({ layout, entry }: { layout: InteriorLayout; entry: TownEntry }) {
  const ref = useRef<InstancedMesh>(null);
  const lastHover = useRef<string | null>(null);
  const parts = useMemo(() => buildParts(layout), [layout]);
  const focus = useWorldStore((s) => s.focus);
  const hoverId = useWorldStore((s) => s.hoverId);
  const { x: lotX, z: lotZ } = entry.lot;

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new Object3D();
    const color = new Color();
    parts.forEach((p, i) => {
      dummy.position.set(...p.position);
      dummy.scale.set(...p.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.set(p.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [parts]);

  const roomOf = (e: ThreeEvent<MouseEvent>) => (e.instanceId === undefined ? undefined : layout.rooms[parts[e.instanceId]?.room ?? -1]);

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const room = roomOf(e);
    if (!room) return;
    lastHover.current = room.id;
    useWorldStore.getState().setHover(room.id, e.nativeEvent.clientX, e.nativeEvent.clientY);
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation(); // the interior sits on top of the ground: a click here must not also pick a district
    if (e.delta > CLICK_SLOP) return;
    const room = roomOf(e);
    if (room) useWorldStore.getState().focusOn({ kind: "room", id: room.id, fileId: entry.id });
  };
  const onOut = () => {
    useWorldStore.getState().clearHoverIf(lastHover.current);
    lastHover.current = null;
  };

  const focused = focus.kind === "room" ? layout.rooms.find((r) => r.id === focus.id) : undefined;
  const hovered = hoverId ? layout.rooms.find((r) => r.id === hoverId) : undefined;
  const labelled = useMemo(() => [...layout.rooms].sort((a, b) => b.width * b.depth - a.width * a.depth).slice(0, MAX_ROOM_LABELS), [layout]);

  return (
    <group position={[lotX, 0, lotZ]}>
      <instancedMesh ref={ref} args={[undefined, undefined, parts.length]} castShadow receiveShadow frustumCulled={false} onPointerMove={onMove} onPointerOut={onOut} onClick={onClick}>
        <boxGeometry args={[1, 1, 1]} />
        <meshToonMaterial gradientMap={toonGradient()} />
      </instancedMesh>
      {labelled.map((r) => (
        <RoomLabel key={r.id} room={r} />
      ))}
      {hovered && hovered !== focused && <RoomOutline room={hovered} color="#ffd54a" opacity={0.3} />}
      {focused && <RoomOutline room={focused} color="#ffffff" opacity={0.28} />}
    </group>
  );
}

function RoomOutline({ room, color, opacity }: { room: RoomLayout; color: string; opacity: number }) {
  return (
    <mesh position={[room.x, room.y + SLAB + ROOM_HEIGHT / 2, room.z]} scale={[room.width + 0.15, ROOM_HEIGHT + 0.15, room.depth + 0.15]} renderOrder={10}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}

function RoomLabel({ room }: { room: RoomLayout }) {
  const height = 0.55;
  const text = room.name === "Whole file" ? "whole file" : room.name;
  const width = Math.min(room.width * 0.9, Math.max(1.5, text.length * height * 0.6));
  const texture = useMemo(() => labelTexture(text, width / height), [text, width]);
  useLayoutEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={[room.x, room.y + SLAB + 0.03, room.z + room.depth * 0.3]} rotation-x={-Math.PI / 2} renderOrder={5}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
