import { Color, InstancedMesh, Object3D, type ShaderMaterial } from "three";

/** Plain helpers that write to three.js objects, kept out of components so React's immutability lint does not apply to them. */
export function setWaterUniforms(material: ShaderMaterial, time: number, night: number, fog: string): void {
  material.uniforms.uTime.value = time;
  material.uniforms.uNight.value = night;
  material.uniforms.uFog.value.set(fog);
}

export interface TreeItem {
  x: number;
  y: number;
  z: number;
  s: number;
  r: number;
  c: string;
}

export function fillForest(mesh: InstancedMesh, items: readonly TreeItem[]): void {
  const o = new Object3D();
  const col = new Color();
  items.forEach((t, i) => {
    o.position.set(t.x, t.y, t.z);
    o.rotation.set(0, t.r, 0);
    o.scale.set(t.s * 0.45, t.s, t.s * 0.45);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i, col.set(t.c));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}
