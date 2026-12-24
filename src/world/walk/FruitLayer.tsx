"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferGeometry, Color, Group, InstancedMesh, Matrix4, MeshToonMaterial, Quaternion, Vector3 } from "three";
import { toonGradient } from "../materials";
import { FRUIT_COLOR, FRUIT_PER_TREE, PICK_FLIGHT, REAL_SIZE, fruitOf, growthOf, orchard, treesNear, type Fruit, type FruitKind } from "../fruit";
import { cutaway, foliageCut } from "./glbKit";
import { PLAYER_SCALE, walkState } from "./state";
import { Mesher } from "./vehicles/builder";

/** How far round the courier fruit is drawn, and at most how many trees' worth (a lawn of orchards stays cheap). */
const DRAW_R = 75;
const MAX_TREES = 90;
const KINDS: readonly FruitKind[] = ["apple", "mango", "orange", "pear", "banana", "coconut"];
/** Where a picked fruit flies to: the courier's hand, about chest high. */
const HAND_Y = 0.95 * PLAYER_SCALE;

const AB = new Vector3();
const AP = new Vector3();
/** The foliage cutaway's own test (glbKit's fragment shader), for a whole fruit at once. */
function inCut(p: Vector3): boolean {
  const cam = cutaway.cam.value;
  AB.subVectors(cutaway.player.value, cam);
  const len2 = AB.lengthSq();
  if (len2 < 1e-6) return false;
  const t = AP.subVectors(p, cam).dot(AB) / len2;
  if (t <= -0.2 || t >= 0.97) return false;
  return AP.addScaledVector(AB, -t).length() < foliageCut.value;
}

/** Draws the first `n` instances of a fruit mesh, just written. */
function show(mesh: InstancedMesh, n: number) {
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

/**
 * One fruit in its tree's model units, centred on where it hangs. The body is white so each instance's colour paints it (ripe or
 * still green); the stem's dark grey takes that colour too, which reads as a darker shade of the fruit.
 */
function fruitGeometry(kind: FruitKind): BufferGeometry {
  const m = new Mesher({ lite: true });
  const W = "#ffffff";
  const STEM = "#4a4a4a";
  if (kind === "apple") m.ball(0.075, W, [0, 0, 0], [1, 0.9, 1]).cyl(0.007, 0.009, 0.045, STEM, [0, 0.075, 0], [0, 0, 0], 5);
  else if (kind === "orange") m.ball(0.078, W, [0, 0, 0]).bead(0.012, STEM, [0, 0.074, 0]);
  else if (kind === "mango") m.ball(0.07, W, [0, -0.01, 0], [0.82, 1.22, 0.95]).cyl(0.006, 0.008, 0.05, STEM, [0, 0.09, 0], [0, 0, 0.2], 5);
  else if (kind === "coconut") m.ball(0.085, W, [0, 0, 0], [1, 1.12, 1]).bead(0.016, STEM, [0, 0.09, 0]);
  else if (kind === "pear") m.ball(0.068, W, [0, -0.025, 0]).ball(0.045, W, [0, 0.045, 0]).cyl(0.006, 0.008, 0.045, STEM, [0, 0.098, 0], [0, 0, 0.25], 5);
  else {
    // A bunch of bananas round its stalk: three hands of curved fingers pointing up and out, darker tips.
    m.cyl(0.03, 0.03, 0.36, "#9a9a9a", [0, 0, 0], [0, 0, 0], 6);
    for (let tier = 0; tier < 3; tier++) {
      const y = 0.12 - tier * 0.11;
      const n = 7 - tier;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + tier * 0.45;
        const r = 0.06 - tier * 0.006;
        const cx = Math.cos(a) * r;
        const cz = Math.sin(a) * r;
        // Each finger leans out from the stalk and curls up at the tip.
        m.cyl(0.02, 0.024, 0.15, W, [cx, y, cz], [Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55], 6);
        m.bead(0.016, STEM, [cx + Math.cos(a) * 0.045, y + 0.07, cz + Math.sin(a) * 0.045]);
      }
    }
  }
  // Drawn in the kit's units; a fruit is scaled with its tree, whose model is REAL_SIZE times bigger per kit unit.
  const k = 1.15 * REAL_SIZE;
  return m.build().scale(k, k, k);
}

/**
 * The fruit on the trees near the courier (D-118): one instanced mesh per kind, filled each frame from the trees within DRAW_R.
 * A picked fruit flies to the courier's hand and is gone; it grows back on its tree, small and green at first, swelling and ripening.
 */
export function FruitLayer() {
  const root = useRef<Group>(null);
  const material = useMemo(() => new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() }), []);
  const meshes = useRef(new Map<FruitKind, InstancedMesh>());
  const near = useRef<{ at: number; fruit: Fruit[] }>({ at: -1, fruit: [] });
  const tmp = useMemo(() => ({ m: new Matrix4(), q: new Quaternion(), p: new Vector3(), s: new Vector3(), c: new Color(), raw: new Color(), ripe: new Color(), up: new Vector3(0, 1, 0) }), []);

  useEffect(() => {
    const group = root.current;
    if (!group) return;
    const made = meshes.current;
    for (const kind of KINDS) {
      const mesh = new InstancedMesh(fruitGeometry(kind), material, kind === "banana" ? MAX_TREES : MAX_TREES * FRUIT_PER_TREE);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.raycast = () => null;
      mesh.name = `fruit:${kind}`;
      mesh.setColorAt(0, tmp.c.set("#ffffff"));
      group.add(mesh);
      made.set(kind, mesh);
    }
    return () => {
      for (const mesh of made.values()) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.dispose();
      }
      made.clear();
      material.dispose();
    };
  }, [material, tmp]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    orchard.now = t;
    const { x, z } = walkState;
    // The set of trees drawn is refreshed a few times a second; the fruit on them every frame.
    if (t - near.current.at > 0.3 || near.current.at < 0) near.current = { at: t, fruit: treesNear(orchard.index, x, z, DRAW_R, MAX_TREES).flatMap(fruitOf) };
    const counts = new Map<FruitKind, number>();
    for (const f of near.current.fruit) {
      const mesh = meshes.current.get(f.kind);
      if (!mesh) continue;
      const i = counts.get(f.kind) ?? 0;
      const p = orchard.picked.get(f.id);
      const g = growthOf(f, t);
      const flying = p ? t - p.t0 : Infinity;
      let k = 1;
      if (flying < PICK_FLIGHT) {
        // Off the branch and into the hand, in an arc.
        const u = flying / PICK_FLIGHT;
        const e = u * u * (3 - 2 * u);
        tmp.p.set(f.x + (x - f.x) * e, f.y + (HAND_Y - f.y) * e + Math.sin(u * Math.PI) * 0.6, f.z + (z - f.z) * e);
        k = 1 - u * 0.35;
      } else if (g > 0) {
        tmp.p.set(f.x, f.y, f.z);
        // A canopy between the camera and the courier is cut away (see createTintMaterial); its fruit goes with it, never left floating.
        if (inCut(tmp.p)) continue;
        // Grows from a small green bud to full size.
        k = 0.3 + 0.7 * g;
      } else continue;
      tmp.q.setFromAxisAngle(tmp.up, f.turn);
      tmp.m.compose(tmp.p, tmp.q, tmp.s.setScalar(f.scale * k));
      mesh.setMatrixAt(i, tmp.m);
      const col = FRUIT_COLOR[f.kind];
      tmp.c.copy(tmp.raw.set(col.raw)).lerp(tmp.ripe.set(col.ripe), flying < PICK_FLIGHT ? 1 : g * g);
      mesh.setColorAt(i, tmp.c);
      counts.set(f.kind, i + 1);
    }
    for (const [kind, mesh] of meshes.current) show(mesh, counts.get(kind) ?? 0);
  });

  return <group ref={root} />;
}
