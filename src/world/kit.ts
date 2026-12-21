"use client";

import { useGLTF } from "@react-three/drei";
import type { BufferGeometry, Mesh } from "three";
import type { PieceName } from "./pieces";

export const KIT_URL = "/models/kit.glb";
export type DecorPiece = "tree_round" | "tree_pine" | "bush" | "fence" | "lamp" | "stall" | "well" | "fountain" | "flowerbed";
export type KitPiece = PieceName | DecorPiece | "animal" | "cloud" | "scaffold" | "window" | "door";

export type Kit = Record<KitPiece, BufferGeometry>;

const NAMES: KitPiece[] = ["body", "roof_gable", "roof_hip", "roof_cone", "roof_flat", "roof_dome", "chimney", "awning", "castle_tower", "dormer", "porch", "window", "door", "tree_round", "tree_pine", "bush", "fence", "lamp", "stall", "well", "fountain", "flowerbed", "animal", "cloud", "scaffold"];

/** Geometry of every kit piece from the GLB built by tools/blender/build_kit.py. Suspends while loading. */
export function useKit(): Kit {
  const gltf = useGLTF(KIT_URL);
  const kit = {} as Kit;
  for (const name of NAMES) {
    const node = gltf.nodes[name] as Mesh | undefined;
    if (!node?.geometry) throw new Error(`The building kit is missing "${name}". Rebuild it with tools/blender/build_kit.py.`);
    kit[name] = node.geometry;
  }
  return kit;
}

useGLTF.preload(KIT_URL);
