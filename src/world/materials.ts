import { DataTexture, MeshToonMaterial, NearestFilter, RedFormat, UnsignedByteType } from "three";

let gradient: DataTexture | null = null;

/** Four soft bands of light: enough to read as toon shading without harsh black shadows. */
export function toonGradient(): DataTexture {
  if (!gradient) {
    const data = new Uint8Array([150, 195, 230, 255]);
    gradient = new DataTexture(data, data.length, 1, RedFormat, UnsignedByteType);
    gradient.minFilter = NearestFilter;
    gradient.magFilter = NearestFilter;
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
