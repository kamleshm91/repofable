"use client";

import { useAnimations, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Group as ThreeGroup, Mesh, MeshToonMaterial, type Group } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { toonGradient } from "../materials";
import { AnimController } from "./animController";
import { PLAYER_SCALE, walkState } from "./state";
import { CARRY_KINDS, type CarryKind } from "../goods";
import { KEEPS_COLOUR, carryGeometry } from "./goodsModels";
import { holding, shopping } from "./shopping";

/** Where in the right forearm bone's frame (model units, the bone running along +y) the courier holds what they took from a shop (D-121). */
export const HAND_HOLD = { x: 0, y: 0.2, z: 0.05 } as const;

/** Shows the item the courier holds, when the bag has changed since the last frame. */
function syncHeld(held: { meshes: Map<CarryKind, Mesh>; version: number }) {
  if (held.version === shopping.version) return;
  held.version = shopping.version;
  const item = holding();
  for (const [kind, m] of held.meshes) {
    m.visible = item?.goods.carry === kind;
    if (m.visible && item) (m.material as MeshToonMaterial).color.set(KEEPS_COLOUR.has(kind) ? "#ffffff" : item.goods.color);
  }
}

export const COURIER_URL = "/models/courier.glb";

/** The courier: GLB with baked vertex colors, toon shaded, driven by the shared walk state. */
export function Courier() {
  const group = useRef<Group>(null);
  const gltf = useGLTF(COURIER_URL);
  const model = useMemo(() => clone(gltf.scene), [gltf.scene]);
  const { actions, mixer } = useAnimations(gltf.animations, group);
  const controller = useMemo(() => new AnimController(actions, walkState), [actions]);

  useEffect(() => {
    const mat = new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() });
    model.traverse((o) => {
      if (o instanceof Mesh) {
        o.material = mat;
        o.frustumCulled = false; // skinned bounds are the rest pose
        o.castShadow = true;
      }
    });
    return () => mat.dispose();
  }, [model]);

  useEffect(() => {
    const done = () => controller.onFinished();
    mixer.addEventListener("finished", done);
    return () => mixer.removeEventListener("finished", done);
  }, [mixer, controller]);

  // What the courier took from a shop last (D-121), in the right hand: one mesh per kind on the forearm bone, the held one shown.
  const held = useMemo(() => {
    const hand = new ThreeGroup();
    hand.name = "courier:held";
    hand.position.set(HAND_HOLD.x, HAND_HOLD.y, HAND_HOLD.z);
    const meshes = new Map<CarryKind, Mesh>();
    for (const kind of CARRY_KINDS) {
      const mesh = new Mesh(carryGeometry(kind), new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() }));
      mesh.visible = false;
      mesh.castShadow = true;
      mesh.raycast = () => null;
      hand.add(mesh);
      meshes.set(kind, mesh);
    }
    return { hand, meshes, version: -1 };
  }, []);
  useEffect(() => {
    const bone = model.getObjectByName("arm_lo.R");
    bone?.add(held.hand);
    return () => {
      held.hand.removeFromParent();
    };
  }, [model, held]);
  useEffect(
    () => () => {
      for (const m of held.meshes.values()) {
        m.geometry.dispose();
        (m.material as MeshToonMaterial).dispose();
      }
    },
    [held],
  );

  useFrame((_, dt) => {
    controller.update(dt);
    syncHeld(held);
  });

  return (
    <group ref={group} scale={PLAYER_SCALE}>
      <primitive object={model} />
    </group>
  );
}

useGLTF.preload(COURIER_URL);
