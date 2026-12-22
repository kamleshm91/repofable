"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { Group } from "three";
import type { LayoutModel } from "@/types";
import { LOOKDEV } from "../lookdev";
import { toonGradient } from "../materials";
import { hour } from "../daynight";
import { BUILDING_ASSETS } from "../assets";
import { fitScale } from "./buildingKit";
import { walkState } from "./state";

const HALL = BUILDING_ASSETS.find((a) => a.archetype === "town_hall");
const SHOW_WITHIN = 280;
/** Clock faces sit this far out from the tower's centre line and this high, in model metres (the tower is 5.56 x 6.5 x 12.4). */
const FACE_OFFSET = { x: 3.0, z: 3.5 };
const FACE_Y = 8.2;
const FACE_R = 0.95;

/**
 * Town-hall clock (style brief S3, hero landmark): four gold-rimmed faces whose hands follow the world's time of day, so the tower tells the hour.
 * The faces are four tiny meshes, drawn only while the courier is near the hall.
 */
export function HallClock({ layout }: { layout: LayoutModel }) {
  const lot = useMemo(() => {
    const id = layout.landmarks.find((l) => l.kind === "town_hall")?.refId;
    return id ? layout.lots.find((l) => l.fileId === id) : undefined;
  }, [layout]);
  const root = useRef<Group>(null);
  const hands = useRef<Array<{ h: Group | null; m: Group | null }>>([{ h: null, m: null }, { h: null, m: null }, { h: null, m: null }, { h: null, m: null }]);
  const grad = useMemo(() => toonGradient(), []);
  useFrame(() => {
    if (!root.current || !lot) return;
    root.current.visible = Math.hypot(walkState.x - lot.x, walkState.z - lot.z) < SHOW_WITHIN;
    if (!root.current.visible) return;
    const t = hour.tod % 12;
    const minute = (hour.tod % 1) * Math.PI * 2;
    const hr = (t / 12) * Math.PI * 2;
    for (const hd of hands.current) {
      if (hd.h) hd.h.rotation.z = -hr;
      if (hd.m) hd.m.rotation.z = -minute;
    }
  });
  if (!lot || !HALL) return null;
  const s = fitScale(HALL, lot);
  const faces = [
    { rot: 0, x: 0, z: FACE_OFFSET.z },
    { rot: Math.PI, x: 0, z: -FACE_OFFSET.z },
    { rot: Math.PI / 2, x: FACE_OFFSET.x, z: 0 },
    { rot: -Math.PI / 2, x: -FACE_OFFSET.x, z: 0 },
  ];
  return (
    <group ref={root} position={[lot.x, 0, lot.z]} rotation={[0, lot.rotationY, 0]} scale={s}>
      {faces.map((f, i) => (
        <group key={i} position={[f.x, FACE_Y, f.z]} rotation={[0, f.rot, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[FACE_R, FACE_R, 0.14, 24]} />
            <meshToonMaterial color="#FFF6DC" gradientMap={grad} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.02]}>
            <torusGeometry args={[FACE_R, 0.11, 8, 24]} />
            <meshToonMaterial color={LOOKDEV.buildings.roofs[3]} gradientMap={grad} />
          </mesh>
          <group position={[0, 0, 0.1]} ref={(g) => { hands.current[i].h = g; }}>
            <mesh position={[0, 0.2, 0]}>
              <boxGeometry args={[0.1, 0.46, 0.05]} />
              <meshToonMaterial color="#3A2A22" gradientMap={grad} />
            </mesh>
          </group>
          <group position={[0, 0, 0.15]} ref={(g) => { hands.current[i].m = g; }}>
            <mesh position={[0, 0.33, 0]}>
              <boxGeometry args={[0.07, 0.7, 0.05]} />
              <meshToonMaterial color="#3A2A22" gradientMap={grad} />
            </mesh>
          </group>
          <mesh position={[0, 0, 0.19]}>
            <sphereGeometry args={[0.09, 8, 6]} />
            <meshToonMaterial color="#E3A21A" gradientMap={grad} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
