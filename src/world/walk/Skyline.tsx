"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";
import type { LayoutModel } from "@/types";
import { toonGradient } from "../materials";
import { walkState } from "./state";

const SHOW_BEYOND = 220;

/** A cheap stand-in for the town hall's tower, visible only from far away so the player can always find the middle. */
export function Skyline({ layout }: { layout: LayoutModel }) {
  const hall = layout.landmarks.find((l) => l.kind === "town_hall");
  const group = useRef<Group>(null);
  useFrame(() => {
    if (!group.current || !hall) return;
    group.current.visible = Math.hypot(walkState.x - hall.x, walkState.z - hall.z) > SHOW_BEYOND;
  });
  if (!hall) return null;
  return (
    <group ref={group} position={[hall.x, 0, hall.z]}>
      <mesh position={[0, 18, 0]}>
        <cylinderGeometry args={[4.6, 5.4, 36, 12]} />
        <meshToonMaterial color="#d9cfc1" gradientMap={toonGradient()} />
      </mesh>
      <mesh position={[0, 46, 0]}>
        <coneGeometry args={[6.4, 22, 12]} />
        <meshToonMaterial color="#e0402c" gradientMap={toonGradient()} />
      </mesh>
    </group>
  );
}
