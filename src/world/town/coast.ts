import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Shape } from "three";
import type { Boat } from "@/lib/town/harbor";
import { breakwater } from "@/lib/town/harbor";
import type { TownPlan } from "@/lib/town/types";

/* Pier, breakwater, lighthouse and the dependency boats. Plain materials: the coast reads from far away, so shape and colour carry it. */

const wood = (c: string) => new MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: false });
export const DECK_Y = 1.05;

export function buildPier(plan: TownPlan): Object3D {
  const { pier } = plan.coast;
  const g = new Group();
  const len = pier.z1 - pier.z0;
  const deck = new Mesh(new BoxGeometry(4.2, 0.28, len), wood("#a37b52"));
  deck.position.set(pier.x, DECK_Y, (pier.z0 + pier.z1) / 2);
  deck.castShadow = deck.receiveShadow = true;
  g.add(deck);
  // plank seams: thin dark strips across the deck
  const seam = new BoxGeometry(4.22, 0.02, 0.05);
  const seams = new InstancedMesh(seam, wood("#5a3f28"), Math.floor(len / 0.9));
  const m = new Matrix4();
  for (let i = 0; i < seams.count; i++) seams.setMatrixAt(i, m.makeTranslation(pier.x, DECK_Y + 0.15, pier.z0 + 0.5 + i * 0.9));
  g.add(seams);
  // piles every 3 m on both sides, down into the water, with rails between them
  const pile = new CylinderGeometry(0.16, 0.2, 5, 8);
  const n = Math.floor(len / 3) + 1;
  const piles = new InstancedMesh(pile, wood("#5d4630"), n * 2);
  const rail = new BoxGeometry(0.08, 0.08, 3);
  const rails = new InstancedMesh(rail, wood("#c9a878"), n * 2);
  const post = new BoxGeometry(0.1, 1, 0.1);
  const posts = new InstancedMesh(post, wood("#c9a878"), n * 2);
  for (let i = 0; i < n; i++)
    for (const s of [-1, 1]) {
      const z = pier.z0 + i * 3;
      const k = i * 2 + (s > 0 ? 1 : 0);
      piles.setMatrixAt(k, m.makeTranslation(pier.x + s * 1.95, DECK_Y - 2.4, z));
      posts.setMatrixAt(k, m.makeTranslation(pier.x + s * 2, DECK_Y + 0.64, z));
      rails.setMatrixAt(k, m.makeTranslation(pier.x + s * 2, DECK_Y + 1.05, z + 1.5));
    }
  for (const i of [piles, posts, rails]) { i.castShadow = true; g.add(i); }
  // a lantern at the pier head
  const head = new Mesh(new CylinderGeometry(0.07, 0.07, 3, 6), wood("#2e2a26"));
  head.position.set(pier.x + 1.9, DECK_Y + 1.6, pier.z1 - 0.4);
  g.add(head);
  return g;
}

export function buildBreakwater(plan: TownPlan): Object3D {
  const rocks = breakwater(plan);
  const mesh = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshStandardMaterial({ color: "#8a8478", roughness: 1, flatShading: true }), rocks.length);
  const o = new Object3D();
  rocks.forEach((r, i) => {
    o.position.set(r.x, 0.2 + r.s * 0.25, r.z);
    o.scale.set(r.s * 1.2, r.s * 0.75, r.s);
    o.rotation.set(0.2, r.rot, 0.1);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  });
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export interface Lighthouse {
  root: Group;
  /** Called each frame: lamp strength 0..1 and elapsed seconds. */
  set(lamps: number, time: number): void;
}

export function buildLighthouse(plan: TownPlan, groundY: number): Lighthouse {
  const { lighthouse } = plan.coast;
  const root = new Group();
  root.position.set(lighthouse.x, groundY, lighthouse.z);
  const base = new Mesh(new CylinderGeometry(5.2, 6, 1.6, 20), new MeshStandardMaterial({ color: "#9a9488", roughness: 1 }));
  base.position.y = 0.6;
  root.add(base);
  // red and white bands, each a tapered cylinder
  const H = 24;
  const bands = 6;
  for (let i = 0; i < bands; i++) {
    const r0 = 4 - (3.6 - 2.3) * 0 - (i / bands) * 1.6;
    const r1 = 4 - ((i + 1) / bands) * 1.6;
    const b = new Mesh(new CylinderGeometry(r1, r0, H / bands + 0.02, 20), new MeshStandardMaterial({ color: i % 2 ? "#f1ece2" : "#cf4a3a", roughness: 0.8 }));
    b.position.y = 1.4 + (i + 0.5) * (H / bands);
    b.castShadow = b.receiveShadow = true;
    root.add(b);
  }
  const top = 1.4 + H;
  const gallery = new Mesh(new CylinderGeometry(3.2, 3.2, 0.4, 20), new MeshStandardMaterial({ color: "#3b3a3c", roughness: 0.7 }));
  gallery.position.y = top + 0.2;
  root.add(gallery);
  const glassMat = new MeshBasicMaterial({ color: "#3a3028" });
  const lantern = new Mesh(new CylinderGeometry(1.7, 1.9, 3, 16), glassMat);
  lantern.position.y = top + 1.9;
  root.add(lantern);
  const roof = new Mesh(new ConeGeometry(2.3, 2.2, 16), new MeshStandardMaterial({ color: "#cf4a3a", roughness: 0.6 }));
  roof.position.y = top + 4.5;
  roof.castShadow = true;
  root.add(roof);
  // the beam: two long soft cones that sweep round; only visible when the lamps are on
  const beamGeo = new ConeGeometry(7, 90, 20, 1, true);
  beamGeo.translate(0, -45, 0);
  // brightest at the lamp, fading to nothing at the far end, so the open cone has no visible cap
  const pos = beamGeo.getAttribute("position");
  const fade = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) fade.fill(Math.max(0, 1 + pos.getY(i) / 90) ** 2, i * 3, i * 3 + 3);
  beamGeo.setAttribute("color", new BufferAttribute(fade, 3));
  beamGeo.rotateZ(Math.PI / 2);
  const beamMat = new MeshBasicMaterial({ color: "#ffe2a0", vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  const beam = new Group();
  const b1 = new Mesh(beamGeo, beamMat);
  const b2 = new Mesh(beamGeo, beamMat);
  b2.rotation.y = Math.PI;
  beam.add(b1, b2);
  beam.position.y = top + 1.9;
  root.add(beam);
  return {
    root,
    set(lamps, time) {
      beam.rotation.y = time * 0.5;
      beamMat.opacity = lamps * 0.3;
      glassMat.color.set("#3a3028").lerp(new Color("#ffd27a").multiplyScalar(5), Math.min(1, lamps * 1.3));
    },
  };
}

/** Hull outline: pointed bow, flat stern. Length along z (bow at -z). */
function hullGeometry(len: number): BufferGeometry {
  const w = len * 0.17;
  const s = new Shape();
  s.moveTo(0, -len / 2);
  s.quadraticCurveTo(w * 1.1, -len * 0.18, w, len * 0.1);
  s.lineTo(w * 0.8, len / 2);
  s.lineTo(-w * 0.8, len / 2);
  s.lineTo(-w, len * 0.1);
  s.quadraticCurveTo(-w * 1.1, -len * 0.18, 0, -len / 2);
  const g = new ExtrudeGeometry(s, { depth: len * 0.12, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1 });
  g.rotateX(Math.PI / 2); // shape y -> z, extrusion goes down
  g.translate(0, len * 0.12, 0);
  return g;
}

export interface BoatView {
  root: Group;
  boats: Array<{ boat: Boat; node: Object3D; phase: number }>;
}

export function buildBoats(boats: Boat[]): BoatView {
  const root = new Group();
  const out: BoatView["boats"] = [];
  const hullCache = new Map<number, BufferGeometry>();
  boats.forEach((b, i) => {
    const node = new Group();
    const key = Math.round(b.length * 2);
    let hull = hullCache.get(key);
    if (!hull) hullCache.set(key, (hull = hullGeometry(b.length)));
    const body = new Mesh(hull, new MeshStandardMaterial({ color: new Color().setHSL(b.hue / 360, 0.7, 0.46), roughness: 0.55 }));
    body.castShadow = true;
    node.add(body);
    const stripe = new Mesh(hull, new MeshStandardMaterial({ color: "#f2ebdc", roughness: 0.6 }));
    stripe.scale.set(1.01, 0.16, 1.01);
    stripe.position.y = b.length * 0.1;
    node.add(stripe);
    if (b.sail) {
      const mast = new Mesh(new CylinderGeometry(0.06, 0.08, b.length * 1.1, 6), wood("#6a4a30"));
      mast.position.set(0, b.length * 0.55, -b.length * 0.05);
      node.add(mast);
      const sh = new Shape();
      sh.moveTo(0, 0);
      sh.lineTo(0, b.length * 0.95);
      sh.lineTo(b.length * 0.42, 0);
      const sail = new Mesh(new BufferGeometry().copy(new ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false })), new MeshStandardMaterial({ color: "#f6efe0", roughness: 0.9, side: DoubleSide }));
      sail.position.set(0.02, b.length * 0.18, -b.length * 0.05);
      sail.rotation.y = Math.PI / 2;
      sail.castShadow = true;
      node.add(sail);
    } else {
      const cabin = new Mesh(new BoxGeometry(b.length * 0.22, b.length * 0.16, b.length * 0.3), new MeshStandardMaterial({ color: "#efe6d2", roughness: 0.7 }));
      cabin.position.set(0, b.length * 0.2, b.length * 0.12);
      cabin.castShadow = true;
      node.add(cabin);
    }
    node.position.set(b.x, 0, b.z);
    node.rotation.y = b.rot;
    root.add(node);
    out.push({ boat: b, node, phase: i * 1.7 });
  });
  return { root, boats: out };
}

export function bobBoats(view: BoatView, time: number): void {
  for (const { boat, node, phase } of view.boats) {
    node.position.y = -0.05 + Math.sin(time * 0.9 + phase) * 0.07;
    node.rotation.z = Math.sin(time * 0.7 + phase) * 0.025;
    node.rotation.x = Math.sin(time * 0.6 + phase * 1.3) * 0.015;
    node.rotation.y = boat.rot + Math.sin(time * 0.15 + phase) * 0.03;
  }
}

