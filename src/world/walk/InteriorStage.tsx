"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Color, InstancedMesh, Object3D, Texture } from "three";
import { useInspection } from "@/lib/code/useInspection";
import { useWorldStore } from "@/store/world";
import type { RepoModel } from "@/types";
import { labelTexture } from "../Ground";
import { layoutInterior } from "../interiorLayout";
import { toonGradient } from "../materials";
import { indexFootprints } from "../stream/collision";
import type { TownEntry } from "../townIndex";
import { teleportTo, world } from "./interactions";
import { PLAYER_SCALE, walkState } from "./state";
import { layoutStage, type Stage, type StageBox, type StageLabel } from "./walkInterior";

/** Opens the interior of the file the courier is entering, and draws it while they are inside. Mounted only then; all of it is disposed on leaving. */
export function InteriorStage({ repo, entries }: { repo: RepoModel; entries: Map<string, TownEntry> }) {
  const fileId = useWorldStore((s) => s.walk.entering ?? s.walk.inside);
  const entry = fileId ? entries.get(fileId) : undefined;
  if (!entry || entry.kind !== "file") return null;
  return <Loader key={entry.id} repo={repo} entry={entry} />;
}

function Loader({ repo, entry }: { repo: RepoModel; entry: TownEntry }) {
  const { state } = useInspection({ repoId: repo.id, id: entry.id, path: entry.path, language: entry.language ?? "other" });
  const stage = useMemo(
    () => (state.status === "ready" ? layoutStage(layoutInterior(entry.id, state.inspection.parse.symbols, state.inspection.parse.lineCount), PLAYER_SCALE) : null),
    [state, entry.id],
  );
  const inside = useWorldStore((s) => s.walk.inside === entry.id);

  useEffect(() => {
    const store = useWorldStore.getState();
    if (state.status === "error") {
      store.setWalk({ entering: null, prompt: "Could not open this file" });
      return;
    }
    if (!stage || store.walk.inside === entry.id) return;
    world.outside = { x: walkState.x, z: walkState.z, yaw: walkState.yaw };
    world.stage = stage;
    world.stageWorld = indexFootprints(stage.footprints);
    teleportTo(stage.spawn.x, stage.spawn.z, stage.spawn.yaw);
    store.setWalk({ inside: entry.id, entering: null, prompt: null });
  }, [stage, state.status, entry.id]);

  if (!stage || !inside) return null;
  return <StageScene stage={stage} />;
}

/** Writes the boxes into an instanced mesh: position, size, turn and colour each. */
function fillBoxes(m: InstancedMesh, boxes: readonly StageBox[]) {
  const o = new Object3D();
  const c = new Color();
  boxes.forEach((b, i) => {
    o.position.set(...b.position);
    o.scale.set(...b.scale);
    o.rotation.set(...(b.rotation ?? [0, 0, 0]));
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
    m.setColorAt(i, c.set(b.color));
  });
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  m.computeBoundingSphere();
}

function StageScene({ stage }: { stage: Stage }) {
  const mesh = useRef<InstancedMesh>(null);
  const glowMesh = useRef<InstancedMesh>(null);
  const gradient = useMemo(() => toonGradient(), []);
  const lit = useMemo(() => stage.boxes.filter((b) => !b.glow), [stage]);
  const glow = useMemo(() => stage.boxes.filter((b) => b.glow), [stage]);

  useLayoutEffect(() => {
    if (mesh.current) fillBoxes(mesh.current, lit);
    if (glowMesh.current) fillBoxes(glowMesh.current, glow);
  }, [lit, glow]);

  return (
    <group>
      <ambientLight intensity={0.9} />
      <instancedMesh ref={mesh} args={[undefined, undefined, lit.length]} castShadow receiveShadow frustumCulled={false} raycast={() => null}>
        <boxGeometry args={[1, 1, 1]} />
        <meshToonMaterial gradientMap={gradient} />
      </instancedMesh>
      {/* Window glass and lamp shades: unlit, so they read as light rather than as painted boxes. */}
      {glow.length > 0 && (
        <instancedMesh ref={glowMesh} args={[undefined, undefined, glow.length]} frustumCulled={false} raycast={() => null}>
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial toneMapped={false} />
        </instancedMesh>
      )}
      {/* Lamplight in each corridor, so the rooms are warm rather than lit by the sun alone. */}
      <pointLight position={[stage.spawn.x, stage.ceilingY * 0.85, stage.spawn.z]} intensity={0.6} distance={stage.bounds.depth} color="#ffe2b0" />
      {/* The ceiling hides the sky and the town; it casts no shadow, so the sun still lights the rooms. */}
      <mesh position={stage.ceiling.position} scale={stage.ceiling.scale} receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshToonMaterial gradientMap={gradient} color={stage.ceiling.color} />
      </mesh>
      {stage.labels.map((l) => (
        <Label key={l.roomId} label={l} />
      ))}
      <Bob stage={stage} />
    </group>
  );
}

/** A small float on each book so it reads as something to use. Writes nothing to React state. */
function Bob({ stage }: { stage: Stage }) {
  const group = useRef<Object3D>(null);
  useFrame(({ clock }) => {
    if (group.current) group.current.position.y = Math.sin(clock.elapsedTime * 2) * 0.06 * PLAYER_SCALE;
  });
  return (
    <group ref={group}>
      {stage.books.map((b) => (
        <mesh key={b.roomId} position={[b.x, 1.9 * PLAYER_SCALE, b.z]} scale={PLAYER_SCALE}>
          <octahedronGeometry args={[0.12, 0]} />
          <meshBasicMaterial color="#ffd54a" toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

function Label({ label }: { label: StageLabel }) {
  const height = label.width / Math.max(2, label.text.length * 0.55);
  const h = Math.min(label.width * 0.45, Math.max(0.9, height));
  const texture: Texture = useMemo(() => labelTexture(label.text, label.width / h), [label.text, label.width, h]);
  useLayoutEffect(() => () => texture.dispose(), [texture]);
  const floor = label.mode === "floor";
  return (
    <group>
      {!floor && (
        // A wooden board behind a room's name, sized to it.
        <mesh position={[label.x, label.y, label.z - 0.03 * PLAYER_SCALE]}>
          <boxGeometry args={[label.width + 0.25 * PLAYER_SCALE, h * 0.62 + 0.2 * PLAYER_SCALE, 0.05 * PLAYER_SCALE]} />
          <meshLambertMaterial color="#5a3a22" />
        </mesh>
      )}
      <mesh position={[label.x, label.y, label.z]} rotation-x={floor ? -Math.PI / 2 : 0} renderOrder={5}>
        <planeGeometry args={[label.width, h]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
