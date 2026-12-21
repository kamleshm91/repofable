"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { useFrame, useThree } from "@react-three/fiber";
import { BoxGeometry, BufferGeometry, Color, InstancedMesh, Material, MeshToonMaterial, Object3D } from "three";
import { toonGradient } from "./materials";
import { useWorldStore } from "@/store/world";
import type { LotLayout } from "@/types";
import { appearanceOf } from "./appearance";
import { GROUND_COLOR } from "./districtColors";
import { facadeFor, selectNear } from "./facade";
import { lotsInTheWay } from "./interiorLayout";
import { useKit } from "./kit";
import { createKitMaterial, createToonMaterial } from "./materials";
import { fileOf, isInFocus } from "./navigation";
import { PALETTE } from "./palette";
import { hour } from "./daynight";
import { timeViewAt, type TimeView } from "./timeView";
import { groupByPiece, piecesForLot, type PieceInstance, type PieceName } from "./pieces";
import { QUALITY_SETTINGS } from "./quality";
import type { TownEntry } from "./townIndex";

const NONE: ReadonlySet<string> = new Set();
const FADE = new Color(GROUND_COLOR);
const FADE_AMOUNT = 0.8;
const MOSS = new Color("#8FB562");
export const LINK_OUT = 1;
export const LINK_IN = 2;
const OUT_TINT = new Color("#2F7FE0");
const IN_TINT = new Color("#F28A1E");
const BOTH_TINT = new Color("#9B59D0");
/** Pointer travel (px) above which a press-and-release was a drag, not a click. */
const CLICK_SLOP = 5;

/** Which lots are fully visible under the current focus, and which are hidden (the entered one, and those in the way of its interior). */
function useVisibility(lots: readonly LotLayout[], entries: ReadonlyMap<string, TownEntry>) {
  const nav = useWorldStore((s) => s.nav);
  const focus = useWorldStore((s) => s.focus);
  const interior = useWorldStore((s) => s.interior);
  const hidden = useMemo(() => {
    const entered = interior ? nav?.lots.get(interior.fileId) : undefined;
    if (!interior || !entered) return NONE;
    return new Set([entered.fileId, ...lotsInTheWay(interior, entered, lots)]);
  }, [interior, nav, lots]);
  const lit = useMemo(() => lots.map((lot) => !nav || isInFocus(nav, focus, lot.fileId)), [lots, nav, focus]);
  const history = useWorldStore((s) => s.history);
  const timeIndex = useWorldStore((s) => s.timeIndex);
  // The slider only changes how houses look (hidden, growing, scaffolded, mossy); the layout is never touched.
  const time = useMemo(() => (history && timeIndex !== null ? timeViewAt(history, Math.min(timeIndex, history.commits.length - 1), lots, entries) : null), [history, timeIndex, lots, entries]);
  const nearHidden = useMemo(() => {
    if (!time) return hidden;
    const set = new Set(hidden);
    lots.forEach((lot, i) => {
      if (time.grow[i] < 1) set.add(lot.fileId);
    });
    return set;
  }, [hidden, time, lots]);
  // Dependency highlight: with a file selected, the files it imports and the files that import it stand out.
  const deps = useWorldStore((s) => s.deps);
  const selectedFile = fileOf(focus);
  const links = useMemo(() => {
    if (!deps || !selectedFile) return null;
    const mine = deps.links.get(selectedFile);
    const kinds = new Uint8Array(lots.length);
    const byId = new Map(lots.map((lot, i) => [lot.fileId, i] as const));
    const mark = (ids: readonly string[] | undefined, bit: number) => ids?.forEach((id) => { const i = byId.get(id); if (i !== undefined) kinds[i] |= bit; });
    mark(mine?.out, LINK_OUT);
    mark(mine?.in, LINK_IN);
    return kinds;
  }, [deps, selectedFile, lots]);
  return { hidden, lit, time, nearHidden, links };
}

interface PieceMeshProps {
  geometry: BufferGeometry;
  material: Material;
  instances: PieceInstance[];
  lots: readonly LotLayout[];
  hidden: ReadonlySet<string>;
  lit: boolean[];
  time: TimeView | null;
  links: Uint8Array | null;
  interactive?: boolean;
}

/** One draw call for every instance of one kit piece. */
function PieceMesh({ geometry, material, instances, lots, hidden, lit, time, links, interactive }: PieceMeshProps) {
  const ref = useRef<InstancedMesh>(null);
  const lastHover = useRef<string | null>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new Object3D();
    const color = new Color();
    instances.forEach((inst, i) => {
      dummy.position.set(...inst.position);
      dummy.rotation.set(0, inst.rotationY, 0);
      const grow = time ? time.grow[inst.lot] : 1;
      // A hidden building (or one the slider has not built yet) shrinks to nothing: it can be neither seen nor hit.
      if (hidden.has(lots[inst.lot].fileId) || grow <= 0) dummy.scale.set(0, 0, 0);
      else if (grow < 1) {
        // A sapling house grows from its own footprint: scale the whole building about the lot's center on the ground.
        const lot = lots[inst.lot];
        dummy.position.set(lot.x + (inst.position[0] - lot.x) * grow, inst.position[1] * grow, lot.z + (inst.position[2] - lot.z) * grow);
        dummy.scale.set(inst.scale[0] * grow, inst.scale[1] * grow, inst.scale[2] * grow);
      } else dummy.scale.set(...inst.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.set(inst.color);
      // Old houses nobody has touched in the window wear moss on their walls.
      if (time && time.mossy[inst.lot] && inst.piece === "body") color.lerp(MOSS, 0.4);
      // Buildings outside the focus fade toward the street color instead of vanishing, so the town keeps its shape.
      const link = links ? links[inst.lot] : 0;
      if (link) {
        // Connected houses keep their look but lean toward blue (imports) or orange (imported by), or violet for both.
        color.lerp(link === LINK_OUT ? OUT_TINT : link === LINK_IN ? IN_TINT : BOTH_TINT, inst.piece === "body" ? 0.35 : 0.5);
      } else if (!lit[inst.lot]) color.lerp(FADE, FADE_AMOUNT);
      mesh.setColorAt(i, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [instances, lots, hidden, lit, time, links]);

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.instanceId === undefined) return;
    e.stopPropagation();
    const lot = lots[instances[e.instanceId].lot];
    lastHover.current = lot.fileId;
    useWorldStore.getState().setHover(lot.fileId, e.nativeEvent.clientX, e.nativeEvent.clientY);
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId === undefined || e.delta > CLICK_SLOP) return;
    e.stopPropagation();
    useWorldStore.getState().focusOn({ kind: "building", id: lots[instances[e.instanceId].lot].fileId });
  };
  const onOut = () => {
    useWorldStore.getState().clearHoverIf(lastHover.current);
    lastHover.current = null;
  };

  if (instances.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, instances.length]}
      castShadow
      receiveShadow
      frustumCulled={false}
      {...(interactive ? { onPointerMove: onMove, onClick, onPointerOut: onOut } : {})}
    />
  );
}

const FALLBACK = { kind: "file", language: null, ext: "" } as const;

/**
 * The whole town's buildings from the kit: one InstancedMesh per piece type, so the aerial view costs
 * about a dozen draw calls however many files there are. Only the bodies react to the pointer.
 */
export function Buildings({ lots, entries }: { lots: readonly LotLayout[]; entries: Map<string, TownEntry> }) {
  const models = useWorldStore((s) => s.buildingModels);
  return models === "box" ? <GreyBoxBuildings lots={lots} entries={entries} /> : <KitBuildings lots={lots} entries={entries} />;
}

const GREY_WALL = "#c9c9c9";
const GREY_ROOF = "#8a8a8a";

/**
 * The plain fallback (`?models=box`): one grey box per lot, with a flatter box on top for the roof, in two draw calls.
 * It needs no GLB, so it is the way to check the town if the kit fails or a device is too weak for it. Same hover, click, fade and history behaviour.
 */
function GreyBoxBuildings({ lots, entries }: { lots: readonly LotLayout[]; entries: Map<string, TownEntry> }) {
  const box = useMemo(() => new BoxGeometry(1, 1, 1), []);
  const material = useMemo(() => createToonMaterial(), []);
  useEffect(
    () => () => {
      box.dispose();
      material.dispose();
    },
    [box, material],
  );
  const { bodies, roofs } = useMemo(() => {
    const bodies: PieceInstance[] = [];
    const roofs: PieceInstance[] = [];
    lots.forEach((lot, i) => {
      bodies.push({ piece: "body", lot: i, position: [lot.x, lot.height / 2, lot.z], rotationY: lot.rotationY, scale: [lot.width, lot.height, lot.length], color: GREY_WALL });
      const rh = Math.min(lot.width, lot.length) * 0.25;
      roofs.push({ piece: "roof_flat", lot: i, position: [lot.x, lot.height + rh / 2, lot.z], rotationY: lot.rotationY, scale: [lot.width * 1.04, rh, lot.length * 1.04], color: GREY_ROOF });
    });
    return { bodies, roofs };
  }, [lots]);
  const { hidden, lit, time, links } = useVisibility(lots, entries);
  useEffect(() => () => useWorldStore.getState().clearHoverIf(null), [lots]);
  return (
    <group>
      <PieceMesh geometry={box} material={material} instances={bodies} lots={lots} hidden={hidden} lit={lit} time={time} links={links} interactive />
      <PieceMesh geometry={box} material={material} instances={roofs} lots={lots} hidden={hidden} lit={lit} time={time} links={links} />
    </group>
  );
}

function KitBuildings({ lots, entries }: { lots: readonly LotLayout[]; entries: Map<string, TownEntry> }) {
  const kit = useKit();
  const material = useMemo(() => createKitMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);
  const groups = useMemo(() => {
    const all = lots.flatMap((lot, i) => piecesForLot(lot, i, appearanceOf(entries.get(lot.fileId) ?? FALLBACK, lot)));
    return groupByPiece(all);
  }, [lots, entries]);
  const { hidden, lit, time, nearHidden, links } = useVisibility(lots, entries);
  // A new town must not keep the previous hover.
  useEffect(() => () => useWorldStore.getState().clearHoverIf(null), [lots]);

  return (
    <group>
      {[...groups.entries()].map(([name, instances]) => (
        <PieceMesh key={name} geometry={kit[name as PieceName]} material={material} instances={instances} lots={lots} hidden={hidden} lit={lit} time={time} links={links} interactive={name === "body"} />
      ))}
      <NearDetails lots={lots} material={material} hidden={nearHidden} />
      <Scaffolds lots={lots} time={time} />
    </group>
  );
}

/** Scaffolding around houses under heavy change: one InstancedMesh, rewritten only when the slider moves. */
function Scaffolds({ lots, time }: { lots: readonly LotLayout[]; time: TimeView | null }) {
  const kit = useKit();
  const ref = useRef<InstancedMesh>(null);
  const material = useMemo(() => createKitMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new Object3D();
    const white = new Color("#ffffff");
    let n = 0;
    if (time) {
      lots.forEach((lot, i) => {
        if (!time.hot[i]) return;
        dummy.position.set(lot.x, lot.height / 2, lot.z);
        dummy.rotation.set(0, lot.rotationY, 0);
        dummy.scale.set(lot.width * 1.18, lot.height * 1.04, lot.length * 1.18);
        dummy.updateMatrix();
        mesh.setMatrixAt(n, dummy.matrix);
        mesh.setColorAt(n, white);
        n++;
      });
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [lots, time]);
  return <instancedMesh ref={ref} args={[kit.scaffold, material, lots.length]} count={0} frustumCulled={false} castShadow raycast={() => null} />;
}

const WINDOW_CAP = 12_000;
const DOOR_CAP = 600;
/** Detail appears once the camera is within this distance of what it looks at (windows are about 1 unit wide). */
const NEAR_MAX_CAMERA_DISTANCE = 260;
const REBUILD_EVERY_MS = 200;
const MOVE_THRESHOLD = 3;

/**
 * Windows and doors, only for buildings near the camera target and only while the camera is close:
 * detail appears with zoom (art-direction rule 3), and the aerial view stays cheap. The two meshes are
 * allocated once at their caps and rewritten in place; nothing here re-renders React.
 */
function NearDetails({ lots, material, hidden }: { lots: readonly LotLayout[]; material: Material; hidden: ReadonlySet<string> }) {
  const kit = useKit();
  // Windows have their own material so they can glow at night without lighting the rest of the kit.
  const windowMaterial = useMemo(() => new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient(), emissive: "#FFD98A", emissiveIntensity: 0 }), []);
  useEffect(() => () => windowMaterial.dispose(), [windowMaterial]);
  const windows = useRef<InstancedMesh>(null);
  const doors = useRef<InstancedMesh>(null);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target: { x: number; z: number } } | null;
  const last = useRef({ x: Infinity, z: Infinity, at: 0, key: "" });
  const nearDetail = useWorldStore((s) => QUALITY_SETTINGS[s.quality].nearDetail);
  const focus = useWorldStore((s) => s.focus);
  const nav = useWorldStore((s) => s.nav);

  useFrame(() => {
    const w = windows.current;
    if (w) (w.material as MeshToonMaterial).emissiveIntensity = hour.look.windowGlow;
    const d = doors.current;
    if (!w || !d || !controls) return;
    const now = performance.now();
    const { x, z } = controls.target;
    const distance = Math.hypot(camera.position.x - x, camera.position.y, camera.position.z - z);
    const active = nearDetail && distance <= NEAR_MAX_CAMERA_DISTANCE;
    // Anything that changes what should be drawn (focus, hidden set, tier) changes this key.
    const key = `${active}|${hidden.size}|${focus.kind}:${"id" in focus ? focus.id : ""}`;
    const moved = Math.hypot(x - last.current.x, z - last.current.z) > MOVE_THRESHOLD;
    if (!moved && key === last.current.key) return;
    if (now - last.current.at < REBUILD_EVERY_MS) return;
    last.current = { x, z, at: now, key };

    if (!active) {
      w.count = 0;
      d.count = 0;
      if (new URLSearchParams(window.location.search).get("debug") === "1") (window as unknown as { __near?: unknown }).__near = { windows: 0, doors: 0, lots: 0, distance };
      return;
    }
    const wanted = (lot: LotLayout) => !hidden.has(lot.fileId) && (!nav || isInFocus(nav, focus, lot.fileId));
    // The detailed area grows with the view, so its edge is not visible, and stays capped by the instance limits.
    const radius = Math.min(140, Math.max(50, distance * 0.55));
    const near = selectNear(lots, { x, z }, radius, wanted, 500);
    const dummy = new Object3D();
    const glow = new Color(PALETTE.windowGlow);
    const white = new Color("#ffffff");
    let wi = 0;
    let di = 0;
    for (const lot of near) {
      for (const item of facadeFor(lot)) {
        const mesh = item.kind === "window" ? w : d;
        const index = item.kind === "window" ? wi : di;
        if (index >= (item.kind === "window" ? WINDOW_CAP : DOOR_CAP)) continue;
        dummy.position.set(...item.position);
        dummy.rotation.set(0, item.rotationY, 0);
        dummy.scale.set(...item.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
        mesh.setColorAt(index, item.kind === "window" ? glow : white);
        if (item.kind === "window") wi++;
        else di++;
      }
    }
    w.count = wi;
    d.count = di;
    // ?debug=1 only, so a test can see how much near detail is drawn.
    if (new URLSearchParams(window.location.search).get("debug") === "1") (window as unknown as { __near?: unknown }).__near = { windows: wi, doors: di, lots: near.length };
    for (const mesh of [w, d]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <>
      <instancedMesh ref={windows} args={[kit.window, windowMaterial, WINDOW_CAP]} count={0} frustumCulled={false} receiveShadow />
      <instancedMesh ref={doors} args={[kit.door, material, DOOR_CAP]} count={0} frustumCulled={false} receiveShadow />
    </>
  );
}

export function HoverHighlight({ entries }: { entries: Map<string, TownEntry> }) {
  const hoverId = useWorldStore((s) => s.hoverId);
  const lot = hoverId ? entries.get(hoverId)?.lot : undefined;
  if (!lot) return null;
  return (
    <mesh
      position={[lot.x, lot.height / 2, lot.z]}
      rotation-y={lot.rotationY}
      scale={[lot.width * 1.04, lot.height * 1.04, lot.length * 1.04]}
      renderOrder={10}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#ffd54a" transparent opacity={0.45} depthWrite={false} />
    </mesh>
  );
}

/** A soft white box around the building the camera is focused on. */
export function FocusMarker({ entries }: { entries: Map<string, TownEntry> }) {
  const focus = useWorldStore((s) => s.focus);
  const interior = useWorldStore((s) => s.interior);
  // Once the interior is open the outside box is hidden, so there is nothing to outline.
  const lot = focus.kind === "building" && !interior ? entries.get(focus.id)?.lot : undefined;
  if (!lot) return null;
  return (
    <mesh position={[lot.x, lot.height / 2, lot.z]} rotation-y={lot.rotationY} scale={[lot.width * 1.06, lot.height * 1.06, lot.length * 1.06]} renderOrder={9}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.3} depthWrite={false} />
    </mesh>
  );
}
