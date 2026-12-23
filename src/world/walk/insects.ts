import { BufferGeometry, Color, ConeGeometry, Float32BufferAttribute, SphereGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Paints every vertex of a geometry one colour, so parts of different colours can be merged into one mesh (and drawn in one call). */
export function tinted(g: BufferGeometry, hex: string): BufferGeometry {
  const n = g.toNonIndexed();
  g.dispose();
  const c = new Color(hex);
  const col = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
  n.setAttribute("color", new Float32BufferAttribute(col, 3));
  return n;
}

/** Merges painted parts into one geometry, keeping a small sphere if merging fails (it does only on mismatched attributes). */
export function mergeParts(parts: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g ?? new SphereGeometry(0.05);
}

/**
 * A thin insect wing (a firefly's or a bee's): a long rounded blade, flat in the XZ plane, hinged at the origin and swept back. `side`
 * mirrors it. Pale at the root, clear towards the tip, with darker veins along it, by vertex shade times `tint`.
 */
export function insectWing(side: 1 | -1, length: number, width: number, tint: [number, number, number]): BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const N = 8;
  // Rim points round an ellipse from the hinge out to the tip and back, the blade leaning backwards.
  const rim = Array.from({ length: N + 1 }, (_, k) => {
    const a = (k / N) * Math.PI;
    const x = (0.5 - 0.5 * Math.cos(a)) * length;
    return [x, Math.sin(a) * width * 0.5 - x * 0.35] as const;
  });
  const lower = rim.map(([x, z], k) => [x, z - Math.sin((k / N) * Math.PI) * width] as const);
  const put = (x: number, z: number, s: number) => {
    pos.push(side * x, 0, z);
    col.push(tint[0] * s, tint[1] * s, tint[2] * s);
  };
  for (let k = 0; k < N; k++) {
    const vein = k % 3 === 0 ? 0.55 : 1;
    put(rim[k][0], rim[k][1], vein);
    put(rim[k + 1][0], rim[k + 1][1], 1);
    put(lower[k][0], lower[k][1], vein);
    put(rim[k + 1][0], rim[k + 1][1], 1);
    put(lower[k + 1][0], lower[k + 1][1], 0.8);
    put(lower[k][0], lower[k][1], vein);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * A bird's wing, seen from above: a broad inner arm and a pointed hand, hinged at the shoulder (origin), x outward and z forward.
 * White or pale grey across the arm, darkening to black at the tip feathers, like a gull's. `span` is one wing's length.
 */
export function birdWing(side: 1 | -1, span: number): BufferGeometry {
  // Leading edge (front) and trailing edge (back) at stations along the span; the trailing edge is notched into primary feathers.
  const lead: Array<[number, number]> = [[0, 0.16], [0.3, 0.2], [0.55, 0.16], [0.8, 0.06], [1, -0.08]];
  const trail: Array<[number, number]> = [[0, -0.22], [0.3, -0.26], [0.55, -0.2], [0.72, -0.28], [0.86, -0.18], [1, -0.08]];
  const shade = (x: number) => (x < 0.5 ? 1 : x < 0.78 ? 0.78 : 0.18);
  const pos: number[] = [];
  const col: number[] = [];
  const put = ([x, z]: readonly [number, number]) => {
    pos.push(side * x * span, 0, z * span);
    const s = shade(x);
    col.push(s, s, s * 1.02);
  };
  // A fan of quads between the two edges, sampled at the same x positions.
  const xs = [0, 0.3, 0.55, 0.72, 0.8, 0.86, 1];
  const at = (edge: Array<[number, number]>, x: number): [number, number] => {
    for (let k = 0; k < edge.length - 1; k++) {
      const [x0, z0] = edge[k];
      const [x1, z1] = edge[k + 1];
      if (x >= x0 && x <= x1) return [x, z0 + ((z1 - z0) * (x - x0)) / (x1 - x0 || 1)];
    }
    return edge[edge.length - 1];
  };
  for (let k = 0; k < xs.length - 1; k++) {
    const a = at(lead, xs[k]);
    const b = at(lead, xs[k + 1]);
    const c = at(trail, xs[k]);
    const d = at(trail, xs[k + 1]);
    put(a); put(b); put(c);
    put(b); put(d); put(c);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** A gull's body, facing +z: a white teardrop, a round head, a yellow beak, dark eyes, a grey back and a fanned tail. */
export function birdBody(len: number): BufferGeometry {
  const s = len;
  return mergeParts([
    tinted(new SphereGeometry(0.14 * s, 10, 7).scale(1, 0.85, 2.6), "#F7F5F0"),
    tinted(new SphereGeometry(0.11 * s, 10, 7).scale(1.1, 0.4, 2.2).translate(0, 0.07 * s, -0.02 * s), "#B9C2CC"),
    tinted(new SphereGeometry(0.11 * s, 10, 7).translate(0, 0.06 * s, 0.36 * s), "#FFFFFF"),
    tinted(new ConeGeometry(0.035 * s, 0.16 * s, 6).rotateX(Math.PI / 2).translate(0, 0.04 * s, 0.53 * s), "#F2B83A"),
    ...[-1, 1].map((k) => tinted(new SphereGeometry(0.02 * s, 6, 4).translate(k * 0.08 * s, 0.09 * s, 0.42 * s), "#1E1E24")),
    tinted(new ConeGeometry(0.13 * s, 0.32 * s, 4).rotateX(-Math.PI / 2).scale(1.4, 0.25, 1).translate(0, 0.02 * s, -0.46 * s), "#E9EBEE"),
    ...[-1, 1].map((k) => tinted(new SphereGeometry(0.025 * s, 5, 4).scale(1, 0.8, 2.2).translate(k * 0.05 * s, -0.1 * s, -0.12 * s), "#E59A3A")),
  ]);
}

/**
 * A blossom petal (D-115): a rounded teardrop, cupped across its width and curled along its length, pale at the tip and deeper at the
 * base where it joined the flower (vertex shade times the instance colour). About `len` long, lying along +z from the origin.
 */
export function petalGeometry(len: number): BufferGeometry {
  const U = 4;
  const Vn = 5;
  const pos: number[] = [];
  const col: number[] = [];
  const at = (u: number, v: number): [number, number, number] => {
    // v runs base to tip; the width swells and comes to a rounded point.
    const w = Math.sin(Math.PI * Math.min(1, v * 1.15)) * 0.42 * len + 0.04 * len;
    const x = (u * 2 - 1) * w;
    const z = v * len - len * 0.5;
    const y = (x * x) / (len * 0.6) + Math.sin(v * Math.PI) * 0.12 * len;
    return [x, y, z];
  };
  for (let j = 0; j < Vn; j++) {
    for (let i = 0; i < U; i++) {
      const q = [[i / U, j / Vn], [(i + 1) / U, j / Vn], [(i + 1) / U, (j + 1) / Vn], [i / U, (j + 1) / Vn]];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        pos.push(...at(q[k][0], q[k][1]));
        const sh = 0.72 + 0.28 * q[k][1];
        col.push(sh, sh, sh);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
