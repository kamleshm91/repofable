import { DataTexture, LinearFilter, MeshToonMaterial, RedFormat, UnsignedByteType } from "three";

let gradient: DataTexture | null = null;

/** A smooth light ramp (filtered, not stepped): rounded, soft shading with no hard bands and no black shadow side. */
export function toonGradient(): DataTexture {
  if (!gradient) {
    const data = new Uint8Array([120, 150, 180, 208, 232, 248, 255]);
    gradient = new DataTexture(data, data.length, 1, RedFormat, UnsignedByteType);
    gradient.minFilter = LinearFilter;
    gradient.magFilter = LinearFilter;
    gradient.needsUpdate = true;
  }
  return gradient;
}

/** One shared material for every kit piece: baked vertex colors times the per-instance color. */
export function createKitMaterial(): MeshToonMaterial {
  return new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() });
}

/** For flat boxes without vertex colors (the interior). */
export function createToonMaterial(): MeshToonMaterial {
  return new MeshToonMaterial({ gradientMap: toonGradient() });
}
