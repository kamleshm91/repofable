import { emptyMesh, type HeightFn, type MeshData } from "../village/meshes";

/** A regular grid over a rectangle sampled from `height`; `color` gives a per-vertex tint. Pure, so it is testable. */
export function gridMesh(height: HeightFn, o: { minX: number; maxX: number; minZ: number; maxZ: number; step: number; tile: number; color: (x: number, z: number, y: number) => [number, number, number] }): MeshData {
  const nx = Math.ceil((o.maxX - o.minX) / o.step) + 1;
  const nz = Math.ceil((o.maxZ - o.minZ) / o.step) + 1;
  const m = emptyMesh();
  m.colors = [];
  const hs = new Float32Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const x = o.minX + ix * o.step;
      const z = o.minZ + iz * o.step;
      const y = height(x, z);
      hs[iz * nx + ix] = y;
      m.positions.push(x, y, z);
      m.uvs.push(x / o.tile, z / o.tile);
      m.colors.push(...o.color(x, z, y));
    }
  }
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const gx = (hs[iz * nx + Math.min(nx - 1, ix + 1)] - hs[iz * nx + Math.max(0, ix - 1)]) / (2 * o.step);
      const gz = (hs[Math.min(nz - 1, iz + 1) * nx + ix] - hs[Math.max(0, iz - 1) * nx + ix]) / (2 * o.step);
      const l = Math.hypot(gx, 1, gz);
      m.normals.push(-gx / l, 1 / l, -gz / l);
    }
  }
  for (let iz = 0; iz < nz - 1; iz++) {
    for (let ix = 0; ix < nx - 1; ix++) {
      const a = iz * nx + ix;
      m.indices.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
    }
  }
  return m;
}

/** A horizontal rectangle at `y` following the ground (lift above it) with uv in meters / tile. */
export function rectPatch(height: HeightFn, r: { x0: number; z0: number; x1: number; z1: number }, lift: number, tile: number, step = 4): MeshData {
  return gridMesh((x, z) => height(x, z) + lift, { minX: r.x0, maxX: r.x1, minZ: r.z0, maxZ: r.z1, step, tile, color: () => [1, 1, 1] });
}
