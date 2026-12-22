"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CanvasTexture, Color, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, SRGBColorSpace } from "three";
import { toonGradient } from "../materials";
import { PLAYER_SCALE, walkState } from "./state";
import { geo, group, mesh } from "./vehicles/models";
import { cruiserAt, type Cruiser, type HarborPlan } from "./harborPlan";

/** Live cruiser positions, for the debug hook and look-dev shots. */
export const harborDebug = { cruisers: [] as Array<{ id: string; kind: string; x: number; z: number }> };

const WATER_Y = -1.0;
const DECK_Y = 0.5;
const SHOW_WITHIN = 360;
const WAKE = 10;

const hsl = (h: number, s: number, l: number) => `#${new Color().setHSL(h / 360, s, l).getHexString()}`;

/** A cartoon boat, bow toward +z: rounded hull, white stripe, cabin or sail. Model units are metres; the caller scales by PLAYER_SCALE. */
function buildBoat(kind: "moored-sail" | "moored-motor" | Cruiser["kind"], hue: number, length: number): Group {
  const g = group("boat");
  const hull = hsl(hue, 0.7, 0.5);
  const trim = hsl(hue, 0.6, 0.86);
  const L = length / PLAYER_SCALE;
  const W = Math.max(1.3, L * 0.34);
  const key = `boat:${kind}:${Math.round(hue / 12)}:${Math.round(L * 4)}`;
  g.add(
    mesh(
      geo(key, (m) => {
        m.box(W, 0.5, L * 0.78, hull, [0, 0.25, -L * 0.06], [0, 0, 0], 0.2);
        m.box(W * 0.98, 0.1, L * 0.8, trim, [0, 0.52, -L * 0.06], [0, 0, 0], 0.04);
        // Pointed bow: a turned square tucked into the front of the hull.
        m.box(W * 0.72, 0.5, W * 0.72, hull, [0, 0.25, L * 0.33], [0, Math.PI / 4, 0], 0.15);
        m.box(W * 0.74, 0.1, W * 0.74, trim, [0, 0.52, L * 0.33], [0, Math.PI / 4, 0], 0.03);
        if (kind === "sail" || kind === "moored-sail") {
          m.cyl(0.04, 0.05, L * 0.95, "#6B4A2E", [0, L * 0.47 + 0.4, 0.1]);
          m.box(0.05, L * 0.62, L * 0.38, "#FFF8EA", [0, L * 0.5, -L * 0.1], [0, 0, 0], 0.02);
          m.box(0.05, L * 0.4, L * 0.22, trim, [0.02, L * 0.5, L * 0.19], [0, 0, 0], 0.02);
          m.ball(0.09, "#FFD84A", [0, L * 0.95 + 0.4, 0.1]);
        } else if (kind === "ferry" || kind === "moored-motor") {
          m.box(W * 0.8, 0.8, L * 0.34, "#FFF3DC", [0, 0.95, -L * 0.14], [0, 0, 0], 0.15);
          m.box(W * 0.86, 0.12, L * 0.38, hull, [0, 1.4, -L * 0.14], [0, 0, 0], 0.04);
          m.cyl(0.12, 0.14, 0.5, "#E04A3A", [0, 1.65, -L * 0.22]);
        } else {
          // Rowing boat: two thwarts and a pair of oars.
          m.box(W * 0.9, 0.08, 0.3, "#8A5A34", [0, 0.6, 0], [0, 0, 0], 0.02);
          m.box(W * 0.9, 0.08, 0.3, "#8A5A34", [0, 0.6, -L * 0.2], [0, 0, 0], 0.02);
          for (const s of [-1, 1]) m.cyl(0.03, 0.03, L * 0.5, "#B98A55", [s * W * 0.7, 0.8, -L * 0.04], [0.1, 0, s * 0.7]);
        }
      }),
    ),
  );
  return g;
}

function labelTexture(text: string, hue: number): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const x = c.getContext("2d");
  if (x) {
    x.fillStyle = "#FFF8EA";
    x.fillRect(0, 0, 256, 64);
    x.strokeStyle = hsl(hue, 0.7, 0.45);
    x.lineWidth = 6;
    x.strokeRect(3, 3, 250, 58);
    x.fillStyle = "#2B2218";
    x.textAlign = "center";
    x.textBaseline = "middle";
    let size = 34;
    x.font = `700 ${size}px system-ui, sans-serif`;
    while (x.measureText(text).width > 232 && size > 14) x.font = `700 ${(size -= 2)}px system-ui, sans-serif`;
    x.fillText(text, 128, 34);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/**
 * The harbor (S5): a walkable wooden pier on the south shore, one moored boat per external package the repo imports (name on the hull, size by
 * how many files use it), and sailboats, rowing boats and a ferry shuttling past with foam wakes. Bobbing and sailing are pure functions of time.
 */
export function HarborLayer({ plan }: { plan: HarborPlan }) {
  const root = useRef<Group>(null);
  const grad = useMemo(() => toonGradient(), []);
  const moored = useMemo(() => plan.boats.map((b) => ({ b, g: buildBoat(b.sail ? "moored-sail" : "moored-motor", b.hue, b.length) })), [plan]);
  const cruisers = useMemo(() => plan.cruisers.map((c) => ({ c, g: buildBoat(c.kind, c.hue, c.length) })), [plan]);
  const plates = useMemo(() => plan.boats.map((b) => labelTexture(b.name, b.hue)), [plan]);
  const wake = useRef<InstancedMesh>(null);
  const wakeGeo = useMemo(() => new PlaneGeometry(1, 1), []);
  const wakeMat = useMemo(() => new MeshBasicMaterial({ color: "#FFFFFF", transparent: true, opacity: 0.4, depthWrite: false }), []);
  const o = useMemo(() => new Object3D(), []);
  const plateGeo = useMemo(() => new PlaneGeometry(1, 0.25), []);
  useEffect(() => () => { plates.forEach((t) => t.dispose()); wakeGeo.dispose(); plateGeo.dispose(); wakeMat.dispose(); }, [plates, wakeGeo, plateGeo, wakeMat]);

  // Plates are children of the moored boats so they bob with them.
  useEffect(() => {
    const made: Mesh[] = [];
    moored.forEach(({ b, g }, i) => {
      const m = new Mesh(plateGeo, new MeshBasicMaterial({ map: plates[i], toneMapped: false }));
      const half = Math.max(1.3, b.length / PLAYER_SCALE * 0.34) / 2;
      m.scale.setScalar(Math.min(2.6, b.length / PLAYER_SCALE * 0.7));
      m.position.set(-b.side * (half + 0.03), 0.38, -0.2);
      m.rotation.y = -b.side * (Math.PI / 2);
      g.add(m);
      made.push(m);
    });
    return () => made.forEach((m) => { m.removeFromParent(); (m.material as MeshBasicMaterial).dispose(); });
  }, [moored, plates, plateGeo]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const r = root.current;
    if (!r) return;
    r.visible = Math.hypot(walkState.x - plan.pier.x, walkState.z - plan.pier.z0) < SHOW_WITHIN;
    if (!r.visible) return;
    moored.forEach(({ b, g }, i) => {
      g.position.set(b.x, WATER_Y - 0.55 + Math.sin(t * 1.1 + i) * 0.06 * PLAYER_SCALE, b.z);
      g.rotation.set(Math.sin(t * 0.9 + i * 2) * 0.03, b.rot + (b.side > 0 ? -Math.PI / 2 * 0 : 0), Math.sin(t * 0.8 + i) * 0.05);
      g.scale.setScalar(PLAYER_SCALE);
    });
    let n = 0;
    const m = wake.current;
    cruisers.forEach(({ c, g }, ci) => {
      const p = cruiserAt(c, t);
      harborDebug.cruisers[ci] = { id: c.id, kind: c.kind, x: p.x, z: p.z };
      g.position.set(p.x, WATER_Y - 0.55 + Math.sin(t * 1.3 + ci) * 0.05 * PLAYER_SCALE, p.z);
      g.rotation.set(0, p.heading, Math.sin(t * 0.9 + ci) * 0.05);
      g.scale.setScalar(PLAYER_SCALE);
      // Wake: foam patches left behind along the path, widening and fading with age.
      if (m) {
        for (let k = 0; k < WAKE; k++) {
          const q = cruiserAt(c, t - k * 0.55);
          const age = k / WAKE;
          o.position.set(q.x, WATER_Y + 0.12, q.z);
          o.rotation.set(-Math.PI / 2, 0, -q.heading);
          o.scale.set(c.length * (0.22 + age * 0.5), c.length * 0.5, 1);
          o.updateMatrix();
          m.setMatrixAt(n++, o.matrix);
        }
      }
    });
    if (m) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
  });

  const { pier } = plan;
  const len = pier.z1 - pier.z0;
  const posts = Math.floor(len / 5);
  return (
    <group ref={root}>
      {moored.map(({ g }, i) => <primitive key={`m${i}`} object={g} />)}
      {cruisers.map(({ g }, i) => <primitive key={`c${i}`} object={g} />)}
      <instancedMesh ref={wake} args={[wakeGeo, wakeMat, plan.cruisers.length * WAKE]} frustumCulled={false} raycast={() => null} />
      {/* Pier deck: planks, edge beams, posts down into the water, and a lantern at the end. */}
      <group position={[pier.x, 0, (pier.z0 + pier.z1) / 2]}>
        <mesh position={[0, DECK_Y, 0]} receiveShadow castShadow>
          <boxGeometry args={[pier.width, 0.3, len]} />
          <meshToonMaterial color="#C79A62" gradientMap={grad} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * (pier.width / 2 - 0.15), DECK_Y + 0.28, 0]} castShadow>
            <boxGeometry args={[0.3, 0.26, len]} />
            <meshToonMaterial color="#7A4E2B" gradientMap={grad} />
          </mesh>
        ))}
        {Array.from({ length: posts + 1 }, (_, i) => {
          const z = -len / 2 + (i * len) / posts;
          return [-1, 1].map((s) => (
            <mesh key={`${i}:${s}`} position={[s * (pier.width / 2 - 0.15), (DECK_Y - 2.2) / 2 + 0.4, z]} castShadow>
              <cylinderGeometry args={[0.22, 0.26, DECK_Y + 2.2, 7]} />
              <meshToonMaterial color="#6B4426" gradientMap={grad} />
            </mesh>
          ));
        })}
        <mesh position={[0, DECK_Y + 2.1, len / 2 - 0.4]}>
          <cylinderGeometry args={[0.1, 0.12, 4, 6]} />
          <meshToonMaterial color="#4A3524" gradientMap={grad} />
        </mesh>
        <mesh position={[0, DECK_Y + 4.3, len / 2 - 0.4]}>
          <sphereGeometry args={[0.45, 10, 8]} />
          <meshBasicMaterial color="#FFD36B" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}
