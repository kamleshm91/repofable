/** Axis-aligned size of a GLB scene, read from its JSON chunk only (accessor min/max survive Draco and meshopt compression). */
export interface GlbBounds {
  size: { x: number; y: number; z: number };
  min: [number, number, number];
  max: [number, number, number];
}

interface GltfNode {
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}
interface Gltf {
  scene?: number;
  scenes?: Array<{ nodes?: number[] }>;
  nodes?: GltfNode[];
  meshes?: Array<{ primitives: Array<{ attributes: { POSITION?: number } }> }>;
  accessors?: Array<{ min?: number[]; max?: number[] }>;
}

type Mat = number[]; // column-major 4x4
const IDENTITY: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mul = (a: Mat, b: Mat): Mat => {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
function local(n: GltfNode): Mat {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

export function glbBounds(bytes: Uint8Array): GlbBounds {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error("not a GLB");
  const jsonLen = view.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen))) as Gltf;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const visit = (i: number, parent: Mat) => {
    const node = (gltf.nodes ?? [])[i];
    const m = mul(parent, local(node));
    if (node.mesh !== undefined) {
      for (const prim of (gltf.meshes ?? [])[node.mesh].primitives) {
        const acc = prim.attributes.POSITION === undefined ? undefined : (gltf.accessors ?? [])[prim.attributes.POSITION];
        if (!acc?.min || !acc.max) continue;
        for (let corner = 0; corner < 8; corner++) {
          const p = [corner & 1 ? acc.max[0] : acc.min[0], corner & 2 ? acc.max[1] : acc.min[1], corner & 4 ? acc.max[2] : acc.min[2]];
          for (let k = 0; k < 3; k++) {
            const v = m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k];
            min[k] = Math.min(min[k], v);
            max[k] = Math.max(max[k], v);
          }
        }
      }
    }
    for (const c of node.children ?? []) visit(c, m);
  };
  const roots = gltf.scenes?.[gltf.scene ?? 0]?.nodes ?? [];
  for (const r of roots) visit(r, IDENTITY);
  return { min, max, size: { x: max[0] - min[0], y: max[1] - min[1], z: max[2] - min[2] } };
}
