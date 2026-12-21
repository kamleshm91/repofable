"use client";

import { useEffect, useRef } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshToonMaterial,
  Quaternion,
  Vector3,
} from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { LayoutModel, LotLayout } from "@/types";
import { assetPath, type AssetLevel } from "../assets";
import { toonGradient } from "../materials";
import { fitScale, pickAsset } from "./buildingKit";
import { walkStats } from "./state";

/** Per-instance wall, roof and accent colors; the `_SLOT` vertex attribute says which one multiplies a vertex (0 keeps its baked color). */
function createMaterial(): MeshToonMaterial {
  const m = new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aSlot;\nattribute vec3 aWall;\nattribute vec3 aRoof;\nattribute vec3 aAccent;")
      .replace(
        "#include <color_vertex>",
        "#include <color_vertex>\n#ifdef USE_COLOR\nvColor.rgb *= aSlot < 0.5 ? vec3(1.0) : 1.25 * (aSlot < 1.5 ? aWall : (aSlot < 2.5 ? aRoof : aAccent));\n#endif",
      );
  };
  return m;
}

let loader: GLTFLoader | null = null;
const cache = new Map<string, Promise<BufferGeometry>>();
const resolvedGeo = new Map<string, BufferGeometry>();

function getLoader(): GLTFLoader {
  if (!loader) {
    const draco = new DRACOLoader().setDecoderPath("/draco/");
    loader = new GLTFLoader().setDRACOLoader(draco);
  }
  return loader;
}

/** One geometry per GLB, shared by every instance; pre-merged into a single BufferGeometry in model space. */
function loadGeometry(url: string): Promise<BufferGeometry> {
  let p = cache.get(url);
  if (!p) {
    p = getLoader()
      .loadAsync(url)
      .then((gltf) => {
        let geo: BufferGeometry | null = null;
        gltf.scene.traverse((o) => {
          if (!geo && o instanceof Mesh) geo = o.geometry as BufferGeometry;
        });
        if (!geo) throw new Error(`no mesh in ${url}`);
        const g = geo as BufferGeometry;
        // three lowercases custom glTF attributes; the shader reads it as aSlot. Far LODs have a slot too.
        const slot = g.getAttribute("_slot") ?? g.getAttribute("_SLOT");
        if (slot) g.setAttribute("aSlot", slot as BufferAttribute);
        else g.setAttribute("aSlot", new BufferAttribute(new Float32Array(g.getAttribute("position").count), 1));
        resolvedGeo.set(url, g);
        return g;
      });
    cache.set(url, p);
  }
  return p;
}

interface Batch {
  mesh: InstancedMesh;
  capacity: number;
}

/** Owns one InstancedMesh per (asset, level): rewritten in place when the set of lots changes, regrown only when it outgrows its capacity. */
class BuildingBatcher {
  private batches = new Map<string, Batch>();
  private material = createMaterial();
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

  update(near: LotLayout[], far: LotLayout[]) {
    this.last = { near, far };
    const groups = new Map<string, LotLayout[]>();
    const add = (lots: LotLayout[], level: AssetLevel) => {
      for (const lot of lots) {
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
      const s = asset.name === name ? fitScale(asset, lot) : 1;
      this.tmpP.set(lot.x, 0, lot.z);
      this.tmpQ.setFromAxisAngle(this.up, lot.rotationY);
      this.tmpS.set(s, s, s);
      this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
      mesh.setMatrixAt(i, this.tmpM);
      this.color.set(lot.style.wallColor);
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
  return <group ref={root} />;
}
