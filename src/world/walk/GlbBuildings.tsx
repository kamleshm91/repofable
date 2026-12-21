"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  BufferGeometry,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
} from "three";
import type { LayoutModel, LotLayout } from "@/types";
import { assetPath, propPath, type AssetLevel } from "../assets";
import { createTintMaterial, loadGeometry, resolvedGeo } from "./glbKit";
import { doorWorld, fitScale, pickAsset } from "./buildingKit";
import { world } from "./interactions";
import { glow } from "./glbKit";
import { hour } from "../daynight";
import { useFrame } from "@react-three/fiber";
import { useWorldStore } from "@/store/world";
import { timeViewAt, type TimeView } from "../timeView";
import type { TownEntry } from "../townIndex";
import { walkStats } from "./state";

interface Batch {
  mesh: InstancedMesh;
  capacity: number;
}

/** Owns one InstancedMesh per (asset, level): rewritten in place when the set of lots changes, regrown only when it outgrows its capacity. */
class BuildingBatcher {
  private batches = new Map<string, Batch>();
  private material = createTintMaterial(false, true);
  private disposed = false;
  /** The history slider's view of each lot, or null for the present. */
  private time: { view: TimeView; index: ReadonlyMap<string, number> } | null = null;
  private moss = new Color("#8FB562");
  private requested = new Set<string>();
  private refreshing = false;
  private last: { near: LotLayout[]; far: LotLayout[] } = { near: [], far: [] };
  private tmpM = new Matrix4();
  private tmpQ = new Quaternion();
  private tmpP = new Vector3();
  private tmpS = new Vector3();
  private up = new Vector3(0, 1, 0);
  private color = new Color();

  constructor(
    private root: Group,
    private hallId: string | undefined,
  ) {}

  private refresh() {
    if (this.refreshing || this.disposed) return;
    this.refreshing = true;
    queueMicrotask(() => {
      this.refreshing = false;
      if (!this.disposed) this.update(this.last.near, this.last.far);
    });
  }

  /** Slider position changed: lots not built yet are hidden, growing ones are small, neglected ones mossy. */
  setTime(time: { view: TimeView; index: ReadonlyMap<string, number> } | null) {
    this.time = time;
    this.update(this.last.near, this.last.far);
  }

  private growOf(lot: LotLayout): number {
    const i = this.time?.index.get(lot.fileId);
    return i === undefined || !this.time ? 1 : this.time.view.grow[i];
  }

  update(near: LotLayout[], far: LotLayout[]) {
    this.last = { near, far };
    // Doors of the detailed buildings, for the enter prompt.
    world.doors = near.flatMap((l) => doorWorld(l, l.fileId === this.hallId) ?? []);
    const groups = new Map<string, LotLayout[]>();
    const add = (lots: LotLayout[], level: AssetLevel) => {
      for (const lot of lots) {
        if (this.growOf(lot) <= 0.02) continue;
        const key = `${pickAsset(lot, lot.fileId === this.hallId).name}|${level}`;
        const list = groups.get(key);
        if (list) list.push(lot);
        else groups.set(key, [lot]);
      }
    };
    add(near, "near");
    add(far, "far");
    for (const [key, b] of this.batches) if (!groups.has(key)) b.mesh.count = 0;
    let tris = 0;
    let loading = 0;
    for (const [key, lots] of groups) {
      const [name, level] = key.split("|") as [string, AssetLevel];
      const url = assetPath(name, level);
      const geo = resolvedGeo.get(url);
      if (!geo) {
        loading++;
        if (!this.requested.has(url)) {
          this.requested.add(url);
          // Many loads finish together; one refresh after them all, not one per file.
          void loadGeometry(url).then(() => this.refresh(), () => undefined);
        }
        continue;
      }
      tris += this.fill(key, geo, lots, level) * (geo.index ? geo.index.count / 3 : 0);
    }
    tris += this.scaffolds(near);
    walkStats.glbTris = tris;
    walkStats.glbPending = loading;
  }

  /** Houses being worked on at the slider's moment (hot files) get a scaffold frame round them. Returns the triangles drawn. */
  private scaffolds(near: LotLayout[]): number {
    const key = "scaffold";
    const url = propPath(key);
    const hot: LotLayout[] = [];
    if (this.time) {
      for (const lot of near) {
        const i = this.time.index.get(lot.fileId);
        if (i !== undefined && this.time.view.hot[i] && this.growOf(lot) > 0.5) hot.push(lot);
      }
    }
    const existing = this.batches.get(key);
    walkStats.scaffolds = hot.length;
    if (hot.length === 0) {
      if (existing) existing.mesh.count = 0;
      return 0;
    }
    const geo = resolvedGeo.get(url);
    if (!geo) {
      if (!this.requested.has(url)) {
        this.requested.add(url);
        void loadGeometry(url).then(() => this.refresh(), () => undefined);
      }
      return 0;
    }
    let b = existing;
    if (!b || b.capacity < hot.length) {
      if (b) {
        b.mesh.removeFromParent();
        b.mesh.dispose();
      }
      const capacity = Math.max(8, 2 ** Math.ceil(Math.log2(hot.length)));
      const g = geo.clone();
      // The frame is a fixed-colour piece; zeroed tints are never read.
      for (const n of ["aWall", "aRoof", "aAccent"]) g.setAttribute(n, new InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
      const mesh = new InstancedMesh(g, this.material, capacity);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.name = `kit:${key}`;
      this.root.add(mesh);
      b = { mesh, capacity };
      this.batches.set(key, b);
    }
    hot.forEach((lot, i) => {
      const asset = pickAsset(lot, lot.fileId === this.hallId);
      const s = fitScale(asset, lot);
      this.tmpP.set(lot.x, 0, lot.z);
      this.tmpQ.setFromAxisAngle(this.up, lot.rotationY);
      // A little wider than the house, and just under its eaves, so the frame reads as a cage round it.
      this.tmpS.set(asset.width * s * 1.25, asset.height * s * 0.95, asset.depth * s * 1.25);
      this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
      b.mesh.setMatrixAt(i, this.tmpM);
    });
    b.mesh.count = hot.length;
    b.mesh.instanceMatrix.needsUpdate = true;
    return hot.length * 240;
  }

  /** Returns the instance count written. */
  private fill(key: string, geo: BufferGeometry, lots: LotLayout[], level: AssetLevel): number {
    let b = this.batches.get(key);
    if (!b || b.capacity < lots.length) {
      if (b) {
        b.mesh.removeFromParent();
        b.mesh.dispose();
      }
      const capacity = Math.max(8, 2 ** Math.ceil(Math.log2(lots.length)));
      const wall = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
      const roof = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
      const accent = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
      // Per-mesh instance attributes need their own geometry object; the buffers it points at are still shared.
      const g = geo.clone();
      g.setAttribute("aWall", wall);
      g.setAttribute("aRoof", roof);
      g.setAttribute("aAccent", accent);
      const mesh = new InstancedMesh(g, this.material, capacity);
      mesh.frustumCulled = false;
      mesh.castShadow = level === "near";
      mesh.receiveShadow = level === "near";
      mesh.name = `kit:${key}`;
      this.root.add(mesh);
      b = { mesh, capacity };
      this.batches.set(key, b);
    }
    const mesh = b.mesh;
    const g = mesh.geometry;
    const wall = g.getAttribute("aWall") as InstancedBufferAttribute;
    const roof = g.getAttribute("aRoof") as InstancedBufferAttribute;
    const accent = g.getAttribute("aAccent") as InstancedBufferAttribute;
    const name = key.split("|")[0];
    lots.forEach((lot, i) => {
      const asset = pickAsset(lot, lot.fileId === this.hallId);
      const grow = this.growOf(lot);
      const s = (asset.name === name ? fitScale(asset, lot) : 1) * (0.25 + 0.75 * grow);
      this.tmpP.set(lot.x, 0, lot.z);
      this.tmpQ.setFromAxisAngle(this.up, lot.rotationY);
      this.tmpS.set(s, s, s);
      this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
      mesh.setMatrixAt(i, this.tmpM);
      this.color.set(lot.style.wallColor);
      const mi = this.time?.index.get(lot.fileId);
      if (mi !== undefined && this.time?.view.mossy[mi]) this.color.lerp(this.moss, 0.55);
      wall.setXYZ(i, this.color.r, this.color.g, this.color.b);
      this.color.set(lot.style.roofColor);
      roof.setXYZ(i, this.color.r, this.color.g, this.color.b);
      this.color.set(lot.style.accentColor);
      accent.setXYZ(i, this.color.r, this.color.g, this.color.b);
    });
    mesh.count = lots.length;
    mesh.instanceMatrix.needsUpdate = true;
    wall.needsUpdate = roof.needsUpdate = accent.needsUpdate = true;
    return lots.length;
  }

  dispose() {
    this.disposed = true;
    for (const b of this.batches.values()) {
      b.mesh.removeFromParent();
      b.mesh.geometry.dispose();
      b.mesh.dispose();
    }
    this.batches.clear();
    this.material.dispose();
  }
}

/**
 * The walk-mode town: Blender kit buildings from GLB, one instanced draw per asset and level. `near` lots (rings 0 and 1) get the full model,
 * `far` lots (ring 2) the 32-triangle silhouette. Colors come from each lot's style, so the same file always looks the same.
 */
export function GlbBuildings({ layout, entries, near, far }: { layout: LayoutModel; entries: Map<string, TownEntry>; near: LotLayout[]; far: LotLayout[] }) {
  const root = useRef<Group>(null);
  const batcher = useRef<BuildingBatcher | null>(null);
  useEffect(() => {
    const hall = layout.landmarks.find((l) => l.kind === "town_hall")?.refId;
    const b = new BuildingBatcher(root.current as Group, hall);
    batcher.current = b;
    return () => {
      b.dispose();
      batcher.current = null;
    };
  }, [layout]);
  const history = useWorldStore((s) => s.history);
  const timeIndex = useWorldStore((s) => s.timeIndex);
  const indexOf = useMemo(() => new Map(layout.lots.map((l, i) => [l.fileId, i] as const)), [layout]);
  const time = useMemo(
    () => (history && timeIndex !== null ? { view: timeViewAt(history, Math.min(timeIndex, history.commits.length - 1), layout.lots, entries), index: indexOf } : null),
    [history, timeIndex, layout, entries, indexOf],
  );
  useEffect(() => {
    batcher.current?.setTime(time);
  }, [time]);
  useEffect(() => {
    batcher.current?.update(near, far);
  }, [near, far, layout]);
  // Windows and lanterns light up with the hour.
  useFrame(() => {
    glow.value = hour.look.windowGlow * 0.6;
  });
  return <group ref={root} />;
}
