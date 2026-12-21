"use client";

import { useAnimations, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Mesh, MeshToonMaterial, type Group } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { toonGradient } from "../materials";
import { AnimController } from "./animController";
import { PLAYER_SCALE, walkState } from "./state";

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

  useFrame((_, dt) => controller.update(dt));

  return (
    <group ref={group} scale={PLAYER_SCALE}>
      <primitive object={model} />
    </group>
  );
}

useGLTF.preload(COURIER_URL);
