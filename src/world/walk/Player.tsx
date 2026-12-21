"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { MathUtils, Vector3, type Group } from "three";
import type { LayoutModel } from "@/types";
import { planIsland } from "../island";
import { buildCollision, resolveMove } from "../stream/collision";
import { PLAYER_SCALE, inputToWorld, turnToward, walkState } from "./state";

const WALK = 4.5 * PLAYER_SCALE;
const RUN = 8 * PLAYER_SCALE;
const RADIUS = 0.4 * PLAYER_SCALE;

/** Grey-box player: keyboard movement with sliding collision and a damped third-person camera. Real character in M2. */
export function Player({ layout, maxDistance }: { layout: LayoutModel; maxDistance: number }) {
  const body = useRef<Group>(null);
  const world = useMemo(() => buildCollision(layout), [layout]);
  const island = useMemo(() => planIsland(layout.bounds, maxDistance), [layout, maxDistance]);
  const keys = useRef(new Set<string>());
  const camera = useThree((s) => s.camera);
  const want = useMemo(() => new Vector3(), []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => keys.current.add(e.code);
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const blur = () => keys.current.clear();
    let drag = false;
    const pd = () => (drag = true);
    const pu = () => (drag = false);
    const pm = (e: PointerEvent) => {
      if (drag) walkState.yaw -= e.movementX * 0.005;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    window.addEventListener("pointerdown", pd);
    window.addEventListener("pointerup", pu);
    window.addEventListener("pointermove", pm);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      window.removeEventListener("pointerdown", pd);
      window.removeEventListener("pointerup", pu);
      window.removeEventListener("pointermove", pm);
    };
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05); // a long frame must not tunnel through a wall
    const k = keys.current;
    const ix = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    const iz = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
    walkState.yaw += ((k.has("KeyQ") ? 1 : 0) - (k.has("KeyE") ? 1 : 0)) * 1.8 * dt;
    walkState.running = k.has("ShiftLeft") || k.has("ShiftRight");
    const speed = walkState.running ? RUN : WALK;
    const [wx, wz] = inputToWorld(walkState.yaw, ix, iz);
    const len = Math.hypot(wx, wz) || 1;
    const tx = (wx / len) * speed * (ix || iz ? 1 : 0);
    const tz = (wz / len) * speed * (ix || iz ? 1 : 0);
    const a = 1 - Math.exp(-12 * dt);
    walkState.vx += (tx - walkState.vx) * a;
    walkState.vz += (tz - walkState.vz) * a;
    const r = resolveMove(world, island, walkState.x, walkState.z, walkState.vx * dt, walkState.vz * dt, RADIUS);
    walkState.x = r.x;
    walkState.z = r.z;
    if (Math.hypot(walkState.vx, walkState.vz) > 0.3) walkState.facing = turnToward(walkState.facing, Math.atan2(-walkState.vx, -walkState.vz), 12 * dt);
    if (body.current) {
      body.current.position.set(walkState.x, 0, walkState.z);
      body.current.rotation.y = walkState.facing;
    }
    // Camera: behind and above, a little further back when running (a small FOV kick comes with the real camera, M2).
    const dist = MathUtils.lerp(7, 9, walkState.running ? 1 : 0) * PLAYER_SCALE;
    const [fx, fz] = [-Math.sin(walkState.yaw), -Math.cos(walkState.yaw)];
    want.set(walkState.x - fx * dist, 4.6 * PLAYER_SCALE, walkState.z - fz * dist);
    camera.position.lerp(want, 1 - Math.exp(-6 * dt));
    camera.lookAt(walkState.x, 1.3 * PLAYER_SCALE, walkState.z);
  });

  return (
    <group ref={body} scale={PLAYER_SCALE}>
      <mesh position={[0, 0.8, 0]}>
        <capsuleGeometry args={[0.32, 0.8, 6, 12]} />
        <meshLambertMaterial color="#e8793a" />
      </mesh>
      <mesh position={[0, 1.65, 0]}>
        <sphereGeometry args={[0.28, 12, 10]} />
        <meshLambertMaterial color="#f2c9a0" />
      </mesh>
      <mesh position={[0, 0.9, 0.3]}>
        <boxGeometry args={[0.35, 0.4, 0.2]} />
        <meshLambertMaterial color="#8f5e3c" />
      </mesh>
    </group>
  );
}
