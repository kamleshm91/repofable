"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BoxGeometry, Color, Group, InstancedMesh, MeshLambertMaterial, Object3D } from "three";
import type { LayoutModel } from "@/types";
import { buildChunkIndex, chunkKey, type Chunk } from "../stream/chunkIndex";
import { StreamPlanner, type Lod } from "../stream/rings";
import { TimeSlicer } from "../stream/scheduler";
import { walkState, walkStats } from "./state";

/** Milliseconds of chunk work allowed per frame (docs/architecture.md section 13). */
const FRAME_BUDGET_MS = 2;

const box = new BoxGeometry(1, 1, 1);
const material = new MeshLambertMaterial({ color: "#ffffff" });

/** Builds one chunk's buildings as a single InstancedMesh. Far chunks use the same boxes; real LODs come with the kit (M4). */
function buildChunk(layout: LayoutModel, chunk: Chunk, lod: Lod): Group {
  const group = new Group();
  group.name = `chunk:${chunk.cx},${chunk.cz}:lod${lod}`;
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

/** Streams the town around the player: plans rings each frame, queues builds and disposals, runs them inside a time budget. */
export function ChunkRenderer({ layout }: { layout: LayoutModel }) {
  const root = useRef<Group>(null);
  const index = useMemo(() => buildChunkIndex(layout), [layout]);
  const planner = useMemo(() => new StreamPlanner(index), [index]);
  const slicer = useMemo(() => new TimeSlicer(), []);
  const live = useRef(new Map<number, Group>());

  useEffect(() => {
    const groups = live.current;
    return () => {
      // Leaving the scene: free every chunk that is still loaded.
      for (const g of groups.values()) {
        g.removeFromParent();
        g.traverse((o) => {
          if (o instanceof InstancedMesh) o.dispose();
        });
      }
      groups.clear();
    };
  }, []);

  useFrame(() => {
    const t0 = performance.now();
    const changes = planner.update(walkState.x, walkState.z, walkState.vx, walkState.vz);
    walkStats.planMs = performance.now() - t0;
    for (const ch of changes) {
      const key = chunkKey(ch.chunk.cx, ch.chunk.cz);
      slicer.enqueue({
        id: key,
        // Loads run before unloads, nearest first. Unloads get a large offset so holes never open under the player.
        priority: ch.to === null ? 1e6 + ch.distance : ch.distance,
        run: () => {
          const b0 = performance.now();
          const old = live.current.get(key);
          if (old) {
            old.removeFromParent();
            old.traverse((o) => {
              if (o instanceof InstancedMesh) o.dispose();
            });
            live.current.delete(key);
            walkStats.disposed++;
          }
          if (ch.to !== null) {
            const g = buildChunk(layout, ch.chunk, ch.to);
            root.current?.add(g);
            live.current.set(key, g);
            walkStats.built++;
          }
          const ms = performance.now() - b0;
          walkStats.buildMs = ms;
          walkStats.maxBuildMs = Math.max(walkStats.maxBuildMs, ms);
        },
      });
    }
    slicer.runFrame(FRAME_BUDGET_MS);
    walkStats.pending = slicer.pending;
    walkStats.chunks = live.current.size;
    let n = 0;
    for (const g of live.current.values()) for (const ch of g.children) if (ch instanceof InstancedMesh) n += ch.count;
    walkStats.instances = n;
  });

  return <group ref={root} />;
}
