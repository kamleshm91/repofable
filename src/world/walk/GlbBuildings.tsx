"use client";

import { useEffect, useRef } from "react";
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
import { assetPath, type AssetLevel } from "../assets";
import { createTintMaterial, loadGeometry, resolvedGeo } from "./glbKit";
import { doorWorld, fitScale, pickAsset } from "./buildingKit";
import { world } from "./interactions";
import { glow } from "./glbKit";
import { hour } from "../daynight";
import { useFrame } from "@react-three/fiber";
import { walkStats } from "./state";

interface Batch {
  mesh: InstancedMesh;
  capacity: number;
}

/** Owns one InstancedMesh per (asset, level): rewritten in place when the set of lots changes, regrown only when it outgrows its capacity. */
export class BuildingBatcher {
  private batches = new Map<string, Batch>();
  private material = createTintMaterial(false, true, false, "near");
  private farMaterial = createTintMaterial(false, true, false, "far");
  private disposed = false;
  private requested = new Set<string>();
  private refreshing = false;
  private last: { near: LotLayout[]; far: LotLayout[] } = { near: [], far: [] };
  private tmpM = new Matrix4();
  private tmpQ = new Quaternion();
  private tmpP = new Vector3();
  private tmpS = new Vector3();
  private up = new Vector3(0, 1, 0);
  private color = new Color();
  /** Lots left out entirely (the entered building and those in the way of its interior in the orbit view). */
  hidden: ReadonlySet<string> = new Set();
  /** Orbit-view tinting: focus fade and dependency colours are applied to each lot's wall, roof and accent. */
  recolor: ((lot: LotLayout, color: Color) => void) | null = null;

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

  /** Sets which lots are left out and how each is tinted, then writes everything again. */
  setView(hidden: ReadonlySet<string>, recolor: ((lot: LotLayout, color: Color) => void) | null) {
    this.hidden = hidden;
    this.recolor = recolor;
    this.update(this.last.near, this.last.far);
  }

  update(near: LotLayout[], far: LotLayout[]) {
    this.last = { near, far };
    // Doors of the detailed buildings, for the enter prompt.
    world.doors = near.flatMap((l) => doorWorld(l, l.fileId === this.hallId) ?? []);
    const groups = new Map<string, LotLayout[]>();
    const add = (lots: LotLayout[], level: AssetLevel) => {
      for (const lot of lots) {
        if (this.hidden.has(lot.fileId)) continue;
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
    walkStats.glbTris = tris;
    walkStats.glbPending = loading;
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
      const mesh = new InstancedMesh(g, level === "far" ? this.farMaterial : this.material, capacity);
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
      const s = asset.name === name ? fitScale(asset, lot) : 1;
      this.tmpP.set(lot.x, 0, lot.z);
      this.tmpQ.setFromAxisAngle(this.up, lot.rotationY);
      this.tmpS.set(s, s, s);
      this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
      mesh.setMatrixAt(i, this.tmpM);
      this.color.set(lot.style.wallColor);
      this.recolor?.(lot, this.color);
      wall.setXYZ(i, this.color.r, this.color.g, this.color.b);
      this.color.set(lot.style.roofColor);
      this.recolor?.(lot, this.color);
      roof.setXYZ(i, this.color.r, this.color.g, this.color.b);
      this.color.set(lot.style.accentColor);
      this.recolor?.(lot, this.color);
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
    this.farMaterial.dispose();
  }
}

/**
 * The walk-mode town: Blender kit buildings from GLB, one instanced draw per asset and level. `near` lots (rings 0 and 1) get the full model,
 * `far` lots (ring 2) the 32-triangle silhouette. Colors come from each lot's style, so the same file always looks the same.
 */
export function GlbBuildings({ layout, near, far }: { layout: LayoutModel; near: LotLayout[]; far: LotLayout[] }) {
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
  useEffect(() => {
    batcher.current?.update(near, far);
  }, [near, far, layout]);
  // Windows and lanterns light up with the hour.
  useFrame(() => {
    glow.value = hour.look.windowGlow * 0.6;
  });
  return <group ref={root} />;
}
