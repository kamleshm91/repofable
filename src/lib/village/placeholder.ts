import { hash32 } from "../layout/random";
import { emptyMesh, mergeMeshes, type MeshData } from "./meshes";

/*
 * Stand-in buildings and lamp posts for the R2 ground work: honest boxes with gable roofs at the planned footprint and class height,
 * so roads, plots and scale can be judged. R4 replaces them with the real kit (this file is then deleted).
 */

/** Footprint and height of a stand-in building (the village and the town plan both feed this). */
export interface PlaceholderBuilding {
  fileId: string;
  x: number;
  y: number;
  z: number;
  w: number;
  l: number;
  height: number;
  storeys: number;
  cls: string;
  rotationY: number;
}

// Mediterranean pastels: ochre, coral, cream, sky blue, sage; terracotta and a few glazed roofs
const PLASTER = [[0.92, 0.74, 0.42], [0.9, 0.5, 0.4], [0.96, 0.91, 0.78], [0.55, 0.74, 0.88], [0.66, 0.78, 0.6], [0.93, 0.8, 0.7]];
const ROOFS = [[0.72, 0.31, 0.2], [0.78, 0.38, 0.22], [0.66, 0.27, 0.18], [0.82, 0.45, 0.26], [0.2, 0.5, 0.6]];

type V3 = [number, number, number];

function addQuad(m: MeshData, a: V3, b: V3, c: V3, d: V3, color: V3): void {
  const base = m.positions.length / 3;
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  nx /= l; ny /= l; nz /= l;
  for (const p of [a, b, c, d]) {
    m.positions.push(...p);
    m.normals.push(nx, ny, nz);
    m.uvs.push(0, 0);
    m.colors!.push(...color);
  }
  m.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** A walled box with a gable roof (ridge along local z) and a door on the +z face, in local coordinates, then placed. */
export function placeholderBuilding(b: PlaceholderBuilding): MeshData {
  const m = emptyMesh();
  m.colors = [];
  const h = hash32(b.fileId);
  const wall = PLASTER[h % PLASTER.length] as V3;
  const roof = ROOFS[(h >>> 4) % ROOFS.length] as V3;
  const hw = b.w / 2;
  const hl = b.l / 2;
  const wallH = Math.min(b.height - 1.2, b.storeys * 2.8);
  const ridge = b.height;
  const over = 0.45;
  const isTower = b.cls === "tower" || b.cls === "town_hall";
  const q = (a: V3, bb: V3, c: V3, d: V3, col: V3) => addQuad(m, a, bb, c, d, col);
  // walls (counter-clockwise seen from outside)
  q([-hw, 0, hl], [hw, 0, hl], [hw, wallH, hl], [-hw, wallH, hl], wall); // front +z
  q([hw, 0, -hl], [-hw, 0, -hl], [-hw, wallH, -hl], [hw, wallH, -hl], wall);
  q([hw, 0, hl], [hw, 0, -hl], [hw, wallH, -hl], [hw, wallH, hl], wall);
  q([-hw, 0, -hl], [-hw, 0, hl], [-hw, wallH, hl], [-hw, wallH, -hl], wall);
  if (isTower) {
    q([-hw - over, wallH, hl + over], [hw + over, wallH, hl + over], [0, ridge, 0], [0, ridge, 0], roof);
    q([hw + over, wallH, -hl - over], [-hw - over, wallH, -hl - over], [0, ridge, 0], [0, ridge, 0], roof);
    q([hw + over, wallH, hl + over], [hw + over, wallH, -hl - over], [0, ridge, 0], [0, ridge, 0], roof);
    q([-hw - over, wallH, -hl - over], [-hw - over, wallH, hl + over], [0, ridge, 0], [0, ridge, 0], roof);
  } else {
    // gable ends (triangles as degenerate quads) and two roof slopes with an overhang
    q([hw, wallH, hl], [-hw, wallH, hl], [0, ridge, hl], [0, ridge, hl], wall);
    q([-hw, wallH, -hl], [hw, wallH, -hl], [0, ridge, -hl], [0, ridge, -hl], wall);
    q([hw + over, wallH - 0.2, hl + over], [0, ridge, hl + over], [0, ridge, -hl - over], [hw + over, wallH - 0.2, -hl - over], roof);
    q([0, ridge, hl + over], [-hw - over, wallH - 0.2, hl + over], [-hw - over, wallH - 0.2, -hl - over], [0, ridge, -hl - over], roof);
  }
  // door: 1.0 x 2.1 m on the front, a hair proud of the wall
  const dz = hl + 0.02;
  q([-0.5, 0, dz], [0.5, 0, dz], [0.5, 2.1, dz], [-0.5, 2.1, dz], [0.28, 0.18, 0.12]);
  // place: rotate about Y (three.js convention), move to the pad
  const s = Math.sin(b.rotationY);
  const c = Math.cos(b.rotationY);
  for (let i = 0; i < m.positions.length; i += 3) {
    const x = m.positions[i];
    const z = m.positions[i + 2];
    m.positions[i] = b.x + x * c + z * s;
    m.positions[i + 1] += b.y;
    m.positions[i + 2] = b.z - x * s + z * c;
    const nx = m.normals[i];
    const nz = m.normals[i + 2];
    m.normals[i] = nx * c + nz * s;
    m.normals[i + 2] = -nx * s + nz * c;
  }
  return m;
}

export function placeholderBuildings(buildings: readonly PlaceholderBuilding[]): MeshData {
  return mergeMeshes(buildings.map(placeholderBuilding));
}

/** Lamp post: a 3.5 m iron post with a lantern box. */
export function lampPosts(lamps: ReadonlyArray<{ x: number; z: number }>, groundY: (x: number, z: number) => number): MeshData {
  const parts: MeshData[] = [];
  for (const l of lamps) {
    const m = emptyMesh();
    m.colors = [];
    const y = groundY(l.x, l.z);
    const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: V3) => {
      const P = (x: number, yy: number, z: number): V3 => [l.x + x, y + yy, l.z + z];
      addQuad(m, P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), col);
      addQuad(m, P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), col);
      addQuad(m, P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), col);
      addQuad(m, P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), col);
      addQuad(m, P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0), col);
    };
    box(-0.06, 0, -0.06, 0.06, 3.1, 0.06, [0.12, 0.13, 0.14]);
    box(-0.18, 3.1, -0.18, 0.18, 3.5, 0.18, [1, 0.86, 0.5]);
    box(-0.22, 3.5, -0.22, 0.22, 3.58, 0.22, [0.1, 0.1, 0.11]);
    parts.push(m);
  }
  return mergeMeshes(parts);
}
