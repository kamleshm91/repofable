import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Euler, Float32BufferAttribute, Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

type V3 = [number, number, number];

/** Collects colored, rounded primitives and merges them into one vertex-colored geometry (one draw call per part). */
export class Mesher {
  private parts: BufferGeometry[] = [];
  private m = new Matrix4();
  private q = new Quaternion();
  /** `lite` trades smoothness for vertices (one rounding step, coarser balls), for models repeated hundreds of times in a town. */
  constructor(private readonly opts: { lite?: boolean } = {}) {}

  private push(geometry: BufferGeometry, color: string, pos: V3, rot: V3, scale: V3) {
    // Primitives differ in whether they are indexed; merging needs them alike.
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    this.q.setFromEuler(new Euler(rot[0], rot[1], rot[2], "YXZ"));
    this.m.compose(new Vector3(...pos), this.q, new Vector3(...scale));
    g.applyMatrix4(this.m);
    const c = new Color(color);
    const n = g.getAttribute("position").count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new Float32BufferAttribute(arr, 3));
    this.parts.push(g);
    return this;
  }

  /** Chunky rounded box, centred at pos. */
  box(w: number, h: number, d: number, color: string, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], r = Math.min(w, h, d) * 0.22) {
    // Rounding a thin part (a post, a limb) shows only up close; lite models give them sharp edges.
    if (this.opts.lite && Math.min(w, h, d) < 0.3) return this.block(w, h, d, color, pos, rot);
    return this.push(new RoundedBoxGeometry(w, h, d, this.opts.lite ? 1 : 2, r), color, pos, rot, [1, 1, 1]);
  }
  /** Cylinder along y by default. */
  cyl(rTop: number, rBottom: number, h: number, color: string, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], seg = 10) {
    return this.push(new CylinderGeometry(rTop, rBottom, h, seg, 1), color, pos, rot, [1, 1, 1]);
  }
  ball(r: number, color: string, pos: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) {
    return this.push(this.opts.lite ? new SphereGeometry(r, 9, 6) : new SphereGeometry(r, 14, 10), color, pos, [0, 0, 0], scale);
  }
  /** A low-poly ball for small goods (fruit, flowers, bottle stoppers): a fraction of `ball`'s vertices. */
  bead(r: number, color: string, pos: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) {
    return this.push(this.opts.lite ? new SphereGeometry(r, 5, 4) : new SphereGeometry(r, 7, 5), color, pos, [0, 0, 0], scale);
  }
  /** A plain box with sharp edges, for small or thin parts where rounding would not show. */
  block(w: number, h: number, d: number, color: string, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]) {
    return this.push(new BoxGeometry(w, h, d), color, pos, rot, [1, 1, 1]);
  }
  ring(r: number, tube: number, color: string, pos: V3 = [0, 0, 0], rot: V3 = [0, Math.PI / 2, 0]) {
    return this.push(new TorusGeometry(r, tube, 6, 16), color, pos, rot, [1, 1, 1]);
  }
  /**
   * A small flower (D-116), not a bead: five flattened petals round a warm brown centre, facing up, at `pos`, with a stem of length
   * `stem` below it when it stands in a bed. `r` is the bloom's radius; `turn` sets where the petals point.
   */
  flower(r: number, color: string, pos: V3, stem = 0, turn = 0) {
    const [x, y, z] = pos;
    if (stem > 0) this.push(new CylinderGeometry(r * 0.1, r * 0.13, stem, 4, 1), "#3E8E35", [x, y - stem / 2, z], [0, 0, 0], [1, 1, 1]);
    for (let k = 0; k < 5; k++) {
      const a = turn + (k * Math.PI * 2) / 5;
      this.push(new SphereGeometry(r * 0.5, 5, 3), color, [x + Math.cos(a) * r * 0.58, y, z + Math.sin(a) * r * 0.58], [0, 0, 0], [1, 0.38, 1]);
    }
    return this.push(new SphereGeometry(r * 0.32, 5, 3), "#B8642A", [x, y + r * 0.1, z], [0, 0, 0], [1, 0.8, 1]);
  }
  build(): BufferGeometry {
    const geo = mergeGeometries(this.parts, false);
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    return geo;
  }
}
