"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";
import { marker } from "./marker";
import { PLAYER_SCALE } from "./state";

/** A tall glowing beam and a ring on the ground where the map marker is, so you can see where you are heading from far away. */
export function MarkerBeacon() {
  const root = useRef<Group>(null);
  useFrame(({ clock }) => {
    const g = root.current;
    if (!g) return;
    g.visible = marker.x !== null;
    if (marker.x === null || marker.z === null) return;
    g.position.set(marker.x, 0, marker.z);
    const pulse = 1 + Math.sin(clock.elapsedTime * 3) * 0.08;
    g.scale.set(pulse, 1, pulse);
  });
  const h = 40 * PLAYER_SCALE;
  return (
    <group ref={root} visible={false}>
      <mesh position={[0, h / 2, 0]} raycast={() => null}>
        <cylinderGeometry args={[0.35 * PLAYER_SCALE, 0.35 * PLAYER_SCALE, h, 12, 1, true]} />
        <meshBasicMaterial color="#ffd23f" transparent opacity={0.35} depthWrite={false} fog={false} />
      </mesh>
      <mesh position={[0, 0.08, 0]} rotation-x={-Math.PI / 2} raycast={() => null}>
        <ringGeometry args={[0.9 * PLAYER_SCALE, 1.3 * PLAYER_SCALE, 32]} />
        <meshBasicMaterial color="#ffd23f" transparent opacity={0.8} depthWrite={false} />
      </mesh>
    </group>
  );
}
