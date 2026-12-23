"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, Matrix4, MeshToonMaterial, SphereGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { LotLayout } from "@/types";
import { BOARD, type Address, type NameBoard } from "../addresses";
import { toonGradient } from "../materials";
import { numberPlaque, PLAQUE_SIZE } from "./numberPlaque";
import { signAtlas, type SignRect } from "./signAtlas";
import { walkState } from "./state";

/** Name boards are read from across a junction; house numbers only from the garden path. */
export const BOARD_RADIUS = 90;
export const PLAQUE_RADIUS = 40;
/** The near set is rebuilt when the player has moved this far from where it was last built. */
const REBUILD_STEP = 15;

const POST = new Color("#2F4A3A");
const PLATE = new Color("#F6F2E4");
const EDGE = new Color("#2F4A3A");
const GILT = new Color("#D9B04A");
const STONE = new Color("#B8B0A2");

function painted(g: BufferGeometry, c: Color): BufferGeometry {
  const n = g.getAttribute("position").count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  return g;
}

/** Plate i of a board (0 is the top one): its height in board units, so posts, plates and text agree. */
export const plateY = (i: number) => BOARD.post - BOARD.plateH / 2 - 0.04 - i * (BOARD.plateH + BOARD.gap);

/**
 * Street name boards at the junctions and number plaques on the houses (D-097). There are thousands in a big town, so only those near the
 * player are built: one merged mesh for posts and plates, and one text atlas, rebuilt when the player has walked REBUILD_STEP.
 */
export function AddressLayer({ boards, addresses, lots, hallId, scale }: { boards: readonly NameBoard[]; addresses: ReadonlyMap<string, Address>; lots: readonly LotLayout[]; hallId?: string; scale: number }) {
  const plaques = useMemo(() => lots.flatMap((l) => {
    const a = addresses.get(l.fileId);
    const p = a ? numberPlaque(l, l.fileId === hallId) : null;
    return a && p ? [{ ...p, label: String(a.number) }] : [];
  }), [lots, addresses, hallId]);
  const [centre, setCentre] = useState<{ x: number; z: number } | null>(null);
  const last = useRef<{ x: number; z: number } | null>(null);
  useFrame(() => {
    const here = { x: walkState.x, z: walkState.z };
    if (last.current && Math.hypot(here.x - last.current.x, here.z - last.current.z) < REBUILD_STEP) return;
    last.current = here;
    setCentre(here);
  });

  const built = useMemo(() => {
    if (!centre) return null;
    const nearBoards = boards.filter((b) => Math.hypot(b.x - centre.x, b.z - centre.z) < BOARD_RADIUS);
    const nearPlaques = plaques.filter((p) => Math.hypot(p.x - centre.x, p.z - centre.z) < PLAQUE_RADIUS);
    const parts: BufferGeometry[] = [];
    const text: Array<{ label: string; x: number; z: number; rotationY: number; rect: SignRect }> = [];
    const m = new Matrix4();
    const s = scale;
    const plateD = 0.04 * s;
    for (const b of nearBoards) {
      const top = plateY(0) + BOARD.plateH / 2;
      const r = BOARD.radius;
      // An old-town street post (D-113): a stone step and a flared iron foot, a slim post with gilt collars, and a ball-and-spike
      // finial above the plates.
      const at = (g: BufferGeometry, y: number) => g.translate(b.x, y * s, b.z);
      parts.push(painted(at(new CylinderGeometry(r * 3.6 * s, r * 4 * s, 0.06 * s, 10), 0.03), STONE));
      parts.push(painted(at(new CylinderGeometry(r * 1.6 * s, r * 2.6 * s, 0.16 * s, 10), 0.14), POST));
      parts.push(painted(at(new CylinderGeometry(r * 2.1 * s, r * 2.1 * s, 0.03 * s, 10), 0.23), GILT));
      parts.push(painted(at(new CylinderGeometry(r * s, r * 1.25 * s, (top + 0.06) * s, 8), (top + 0.06) / 2), POST));
      parts.push(painted(at(new CylinderGeometry(r * 1.7 * s, r * 1.7 * s, 0.025 * s, 10), top * 0.55), GILT));
      parts.push(painted(at(new CylinderGeometry(r * 1.9 * s, r * 1.5 * s, 0.05 * s, 10), top + 0.08), GILT));
      parts.push(painted(at(new SphereGeometry(r * 1.7 * s, 10, 6), top + 0.15), POST));
      parts.push(painted(at(new ConeGeometry(r * 0.6 * s, 0.12 * s, 6), top + 0.25), GILT));
      b.plates.forEach((p, i) => {
        const y = plateY(i) * s;
        m.makeRotationY(p.rotationY).setPosition(b.x, y, b.z);
        // A dark rim with the light face in front of it, so the board reads at a distance; round knobs on its ends and gilt collars on the post
        // above and below it.
        parts.push(painted(new BoxGeometry(BOARD.plateW * s, BOARD.plateH * s, plateD).applyMatrix4(m), EDGE));
        parts.push(painted(new BoxGeometry((BOARD.plateW - 0.035) * s, (BOARD.plateH - 0.035) * s, plateD * 1.3).applyMatrix4(m), PLATE));
        for (const e of [-1, 1]) parts.push(painted(new CylinderGeometry(0.03 * s, 0.03 * s, (BOARD.plateH + 0.02) * s, 8).translate((e * BOARD.plateW * s) / 2, 0, 0).applyMatrix4(m), EDGE));
        for (const e of [-1, 1]) parts.push(painted(new SphereGeometry(0.035 * s, 8, 5).translate((e * BOARD.plateW * s) / 2, ((BOARD.plateH + 0.02) * s) / 2, 0).applyMatrix4(m), GILT));
        for (const e of [-1, 1]) parts.push(painted(new CylinderGeometry(r * 1.6 * s, r * 1.6 * s, 0.03 * s, 8).translate(0, (e * (BOARD.plateH + 0.03) * s) / 2, 0).applyMatrix4(m), GILT));
        const rect: SignRect = { w: (BOARD.plateW - 0.06) * s, h: (BOARD.plateH - 0.05) * s, y, z: plateD * 0.65 };
        // Both faces: the name reads from either side of the street.
        text.push({ label: p.name, x: b.x, z: b.z, rotationY: p.rotationY, rect }, { label: p.name, x: b.x, z: b.z, rotationY: p.rotationY + Math.PI, rect });
      });
    }
    for (const p of nearPlaques) {
      m.makeRotationY(p.rotationY).setPosition(p.x, p.y, p.z);
      parts.push(painted(new BoxGeometry(PLAQUE_SIZE.w * p.scale, PLAQUE_SIZE.h * p.scale, 0.03 * p.scale).applyMatrix4(m), EDGE));
      parts.push(painted(new BoxGeometry((PLAQUE_SIZE.w - 0.03) * p.scale, (PLAQUE_SIZE.h - 0.03) * p.scale, 0.04 * p.scale).applyMatrix4(m), PLATE));
      text.push({ label: p.label, x: p.x, z: p.z, rotationY: p.rotationY, rect: { w: (PLAQUE_SIZE.w - 0.05) * p.scale, h: (PLAQUE_SIZE.h - 0.05) * p.scale, y: p.y, z: 0.021 * p.scale } });
    }
    const geo = parts.length ? mergeGeometries(parts, false) : null;
    parts.forEach((g) => g.dispose());
    return { geo, atlas: signAtlas(text) };
  }, [centre, boards, plaques, scale]);

  useEffect(() => () => {
    built?.geo?.dispose();
    built?.atlas?.geometry.dispose();
    built?.atlas?.texture.dispose();
  }, [built]);
  const mat = useMemo(() => new MeshToonMaterial({ gradientMap: toonGradient(), vertexColors: true }), []);
  const textMat = useMemo(() => (built?.atlas ? new MeshToonMaterial({ gradientMap: toonGradient(), map: built.atlas.texture, transparent: true, alphaTest: 0.2 }) : null), [built]);
  useEffect(() => () => textMat?.dispose(), [textMat]);
  useEffect(() => () => mat.dispose(), [mat]);
  if (!built) return null;
  return (
    <group>
      {built.geo && <mesh geometry={built.geo} material={mat} castShadow raycast={() => null} />}
      {built.atlas && textMat && <mesh geometry={built.atlas.geometry} material={textMat} raycast={() => null} />}
    </group>
  );
}
