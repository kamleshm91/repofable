"use client";

import { useTexture } from "@react-three/drei";
import { useMemo } from "react";
import { CanvasTexture, LinearFilter, RepeatWrapping, SRGBColorSpace, type Texture } from "three";

export interface PbrSet {
  map: Texture;
  normalMap: Texture;
  roughnessMap: Texture;
}

/** A CC0 texture set from public/textures (see SOURCES.md): repeating, with sRGB color. */
export function usePbr(name: string): PbrSet {
  const [map, normalMap, roughnessMap] = useTexture([`/textures/${name}_diff.jpg`, `/textures/${name}_nor.jpg`, `/textures/${name}_rough.jpg`], (loaded) => {
    const list = Array.isArray(loaded) ? loaded : [loaded];
    list.forEach((t, i) => {
      t.wrapS = t.wrapT = RepeatWrapping;
      t.anisotropy = 8;
      if (i === 0) t.colorSpace = SRGBColorSpace;
    });
  });
  return { map, normalMap, roughnessMap };
}

/** Alpha profile across a ribbon: solid in the middle, fading to nothing at both edges (the grass-to-mud blend along streets). */
export function useEdgeFade(edge = 0.18): Texture {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 4;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    const grad = g.createLinearGradient(0, 0, 128, 0);
    grad.addColorStop(0, "#000");
    grad.addColorStop(edge, "#fff");
    grad.addColorStop(1 - edge, "#fff");
    grad.addColorStop(1, "#000");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 4);
    const t = new CanvasTexture(c);
    t.minFilter = LinearFilter;
    return t;
  }, [edge]);
}
