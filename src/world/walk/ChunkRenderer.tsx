"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BoxGeometry, Color, Group, InstancedMesh, MeshLambertMaterial, Object3D } from "three";
import type { LayoutModel, LotLayout } from "@/types";
import { buildChunkIndex, chunkKey, type Chunk } from "../stream/chunkIndex";
import { DEFAULT_RINGS, StreamPlanner, frameBudgetForSpeed, ringsForSpeed, scaleRings, type Lod } from "../stream/rings";
import { useWorldStore } from "@/store/world";
import { QUALITY_SETTINGS } from "../quality";
import { TimeSlicer } from "../stream/scheduler";
import { world } from "./interactions";
import { walkState, walkStats } from "./state";

/** Milliseconds of chunk work allowed per frame (docs/architecture.md section 13). */
const FRAME_BUDGET_MS = 2;

const box = new BoxGeometry(1, 1, 1);
const material = new MeshLambertMaterial({ color: "#ffffff" });

/** Far chunks (ring 3) are plain colored boxes in one InstancedMesh; nearer chunks hand their lots to the kit buildings instead. */
function buildChunk(layout: LayoutModel, chunk: Chunk): Group {
  const group = new Group();
  group.name = `chunk:${chunk.cx},${chunk.cz}:far`;
  if (chunk.lots.length === 0) return group;
  const mesh = new InstancedMesh(box, material, chunk.lots.length);
  const o = new Object3D();
  const c = new Color();
  chunk.lots.forEach((li, i) => {
    const l = layout.lots[li];
    o.position.set(l.x, l.height / 2, l.z);
    o.rotation.set(0, l.rotationY, 0);
    o.scale.set(l.width, l.height, l.length);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i, c.set(l.style.wallColor));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = true;
  mesh.computeBoundingSphere();
  group.add(mesh);
  return group;
}

/** How often (ms) the set of detailed lots is handed to the kit renderer: it rebuilds its instances each time. */
const EMIT_EVERY_MS = 150;

interface Live {
  lod: Lod;
  chunk: Chunk;
  /** Far boxes only; near and mid chunks have none. */
  group: Group | null;
}

function disposeGroup(g: Group) {
  g.removeFromParent();
  g.traverse((o) => {
    if (o instanceof InstancedMesh) o.dispose();
  });
}

/**
 * Streams the town around the player: plans rings each frame, queues builds and disposals, runs them inside a time
 * budget. Chunks in rings 0 to 2 report their lots through `onLots` (drawn by the kit buildings); ring 3 draws boxes.
 */
export function ChunkRenderer({ layout, onLots, glb }: { layout: LayoutModel; onLots: (near: LotLayout[], far: LotLayout[]) => void; glb: boolean }) {
  const root = useRef<Group>(null);
  const index = useMemo(() => buildChunkIndex(layout), [layout]);
  const planner = useMemo(() => new StreamPlanner(index), [index]);
  const slicer = useMemo(() => new TimeSlicer(), []);
  const ringFactor = useWorldStore((s) => QUALITY_SETTINGS[s.quality].rings);
  const speedBucket = useRef(0);
  useEffect(() => {
    speedBucket.current = 0;
    planner.setConfig(scaleRings(DEFAULT_RINGS, ringFactor));
  }, [planner, ringFactor]);
  const live = useRef(new Map<number, Live>());
  const retire = useRef<Group[]>([]);
  const dirty = useRef(false);
  const lastEmit = useRef(0);

  useEffect(() => {
    const map = live.current;
    return () => {
      for (const l of map.values()) if (l.group) disposeGroup(l.group);
      for (const g of retire.current) disposeGroup(g);
      map.clear();
      retire.current = [];
      onLots([], []);
    };
  }, [onLots]);

  useFrame(() => {
    const t0 = performance.now();
    // Inside a building the courier stands far from the town: keep it streamed around the door, so leaving shows no pop-in.
    const inside = world.stage !== null;
    // Faster than walking (the courier's tricycle): load further and spend more of the frame on loading.
    const speed = Math.hypot(walkState.vx, walkState.vz);
    const bucket = Math.round(speed / 3);
    if (bucket !== speedBucket.current) {
      speedBucket.current = bucket;
      planner.setConfig(ringsForSpeed(scaleRings(DEFAULT_RINGS, ringFactor), bucket * 3));
    }
    const changes = inside ? planner.update(world.outside.x, world.outside.z, 0, 0) : planner.update(walkState.x, walkState.z, walkState.vx, walkState.vz);
    walkStats.planMs = performance.now() - t0;
    for (const ch of changes) {
      const key = chunkKey(ch.chunk.cx, ch.chunk.cz);
      slicer.enqueue({
        id: key,
        // Loads run before unloads, nearest first, so no hole opens under the player.
        priority: ch.to === null ? 1e6 + ch.distance : ch.distance,
        run: () => {
          const b0 = performance.now();
          const old = live.current.get(key);
          if (old?.group) {
            // A far box going to near detail stays until the kit has drawn the same lots (next emit).
            if (ch.to !== null && ch.to < 2) retire.current.push(old.group);
            else disposeGroup(old.group);
            walkStats.disposed++;
          }
          if (ch.to === null) live.current.delete(key);
          else {
            const group = ch.to === 2 && !glb ? buildChunk(layout, ch.chunk) : null;
            if (group) root.current?.add(group);
            live.current.set(key, { lod: ch.to, chunk: ch.chunk, group });
            walkStats.built++;
          }
          dirty.current = true;
          const ms = performance.now() - b0;
          walkStats.buildMs = ms;
          walkStats.maxBuildMs = Math.max(walkStats.maxBuildMs, ms);
        },
      });
    }
    slicer.runFrame(Math.max(FRAME_BUDGET_MS, frameBudgetForSpeed(speed)));
    walkStats.pending = slicer.pending;
    walkStats.chunks = live.current.size;

    if (dirty.current && t0 - lastEmit.current > EMIT_EVERY_MS) {
      dirty.current = false;
      lastEmit.current = t0;
      const lots: LotLayout[] = [];
      const far: LotLayout[] = [];
      let boxes = 0;
      for (const l of live.current.values()) {
        if (l.lod < 2) for (const i of l.chunk.lots) lots.push(layout.lots[i]);
        else if (glb) for (const i of l.chunk.lots) far.push(layout.lots[i]);
        else boxes += l.chunk.lots.length;
      }
      onLots(lots, far);
      for (const g of retire.current) disposeGroup(g);
      retire.current = [];
      walkStats.instances = boxes;
      walkStats.kitLots = lots.length;
      walkStats.farLots = far.length;
    }
  });

  return <group ref={root} />;
}
