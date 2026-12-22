"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { Group, InstancedMesh, Matrix4, MeshToonMaterial, Quaternion, Vector3 } from "three";
import { useWorldStore } from "@/store/world";
import type { LayoutModel } from "@/types";
import { propPath } from "../assets";
import { planDecor } from "../decor";
import { planMeadows } from "../life";
import { labelTexture } from "../Ground";
import type { IslandPlan } from "../island";
import { QUALITY_SETTINGS } from "../quality";
import { PLAYER_SCALE } from "./state";
import { commit, createBatch, createTintMaterial, foliageCut, loadGeometry, resolvedGeo, swayTime, writeInstance } from "./glbKit";
import { decorToProps, plotFenceEvery, planDistrictSigns, planExtras, planMeadowProps, planPlotFences, planStreetside, planWindmill, type DistrictSign, type PropItem } from "./propPlan";

const SWAYING = new Set(["tree-oak-a", "tree-oak-b", "tree-oak-c", "tree-pine-a", "tree-pine-b", "bush-a", "bush-b"]);
const UP = new Vector3(0, 1, 0);

/** Loads every asset in `names`; returns true once all geometries are ready. */
function useGeometries(names: readonly string[]): boolean {
  const key = names.join("|");
  const [done, setDone] = useState<string>("");
  useEffect(() => {
    let live = true;
    void Promise.all(names.map((n) => loadGeometry(propPath(n)))).then(() => live && setDone(key), () => undefined);
    return () => {
      live = false;
    };
    // `names` is derived from `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return done === key;
}

/**
 * Scenery from the Blender kit: the decor plan's trees, hedges, fences, lamps, wells, stalls, fountain and flowerbeds, plus benches, crates,
 * haystacks and carts, and one windmill with turning blades. One InstancedMesh per asset; positions and sizes match the collision footprints.
 */
export function PropLayer({ layout, island }: { layout: LayoutModel; island: IslandPlan | null }) {
  const budget = useWorldStore((s) => QUALITY_SETTINGS[s.quality].decor);
  const items = useMemo(() => [...decorToProps(planDecor(layout, budget)), ...(budget > 0 ? [...planExtras(layout, PLAYER_SCALE), ...planDistrictSigns(layout, PLAYER_SCALE), ...planStreetside(layout, PLAYER_SCALE, Math.round(budget / 8)), ...planPlotFences(layout, PLAYER_SCALE, plotFenceEvery(budget)).items, ...planMeadowProps(planMeadows(layout, Math.round(budget / 60)), PLAYER_SCALE)] : [])], [layout, budget]);
  const windmill = useMemo(() => (budget > 0 && island ? planWindmill(layout, island) : null), [layout, island, budget]);
  const names = useMemo(() => [...new Set([...items.map((i) => i.asset), ...(windmill ? ["windmill", "windmill-blades"] : [])])].sort(), [items, windmill]);
  const ready = useGeometries(names);
  const root = useRef<Group>(null);
  const blades = useRef<InstancedMesh | null>(null);
  const bladeM = useRef({ pos: new Vector3(), q: new Quaternion(), s: new Vector3(), m: new Matrix4() });

  useEffect(() => {
    const group = root.current;
    if (!group || !ready) return;
    const plain = createTintMaterial(false);
    // Trees and bushes join the cutaway: a canopy between the camera and the courier is not drawn, so it never fills the screen (S6 review).
    const sway = createTintMaterial(true, true, false, null, foliageCut);
    const meshes: InstancedMesh[] = [];
    const byAsset = new Map<string, PropItem[]>();
    for (const it of items) byAsset.set(it.asset, [...(byAsset.get(it.asset) ?? []), it]);
    const m = new Matrix4();
    const q = new Quaternion();
    const p = new Vector3();
    const s = new Vector3();
    const make = (asset: string, list: PropItem[], material: MeshToonMaterial) => {
      const geo = resolvedGeo.get(propPath(asset));
      if (!geo) return null;
      const mesh = createBatch(geo, material, list.length);
      list.forEach((it, i) => {
        q.setFromAxisAngle(UP, it.rotationY);
        m.compose(p.set(it.x, 0, it.z), q, s.setScalar(it.scale));
        writeInstance(mesh, i, m, it.wall, it.roof, it.accent);
      });
      commit(mesh, list.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.raycast = () => null;
      mesh.name = `prop:${asset}`;
      group.add(mesh);
      meshes.push(mesh);
      return mesh;
    };
    for (const [asset, list] of byAsset) make(asset, list, SWAYING.has(asset) ? sway : plain);
    if (windmill) {
      const white = "#ffffff";
      make("windmill", [{ asset: "windmill", x: windmill.x, z: windmill.z, rotationY: windmill.rotationY, scale: windmill.scale, wall: "#F5E6C8", roof: "#C9553B", accent: white }], plain);
      blades.current = make("windmill-blades", [{ asset: "windmill-blades", x: windmill.x, z: windmill.z, rotationY: windmill.rotationY, scale: windmill.scale, wall: white, roof: white, accent: white }], plain);
    }
    return () => {
      blades.current = null;
      for (const mesh of meshes) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.dispose();
      }
      plain.dispose();
      sway.dispose();
    };
  }, [ready, items, windmill]);

  useFrame(({ clock }) => {
    const reduced = useWorldStore.getState().reducedMotion;
    swayTime.value = reduced ? 0 : clock.elapsedTime;
    const mesh = blades.current;
    if (!mesh || !windmill) return;
    // Hub position in model space (glTF axes), turned and scaled with the building; the blades then spin about the building's own front axis.
    const b = bladeM.current;
    const sc = windmill.scale;
    const hub = b.pos.set(0, 2.35 * sc, 0.9 * sc).applyAxisAngle(UP, windmill.rotationY);
    hub.x += windmill.x;
    hub.z += windmill.z;
    const spin = reduced ? 0 : clock.elapsedTime * 0.6;
    b.q.setFromAxisAngle(UP, windmill.rotationY);
    const roll = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), spin);
    b.q.multiply(roll);
    b.m.compose(hub, b.q, b.s.setScalar(sc));
    mesh.setMatrixAt(0, b.m);
    mesh.instanceMatrix.needsUpdate = true;
  });

  const signs = useMemo(() => items.filter((i): i is DistrictSign => i.asset === "district-sign"), [items]);
  return (
    <group>
      <group ref={root} />
      {signs.map((sg) => (
        <SignText key={sg.folderId} sign={sg} />
      ))}
    </group>
  );
}

/** The folder name painted on a district board's face (canvas texture, so no font downloads). Model front is +Z; the board centre sits 0.98 up. */
function SignText({ sign }: { sign: DistrictSign }) {
  const texture = useMemo(() => labelTexture(sign.text, 1.4 / 0.4), [sign.text]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <group position={[sign.x, 0, sign.z]} rotation-y={sign.rotationY} scale={sign.scale}>
      <mesh position={[0, 0.98, 0.075]} raycast={() => null}>
        <planeGeometry args={[1.4, 0.4]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
