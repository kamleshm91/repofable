"use client";

import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useRef } from "react";
import { MathUtils, type Group, type PerspectiveCamera } from "three";
import type { IslandPlan } from "../island";
import { cameraClearance, resolveMove, type CollisionWorld } from "../stream/collision";
import { Courier } from "./Courier";
import { dustQueue } from "./Dust";
import { NO_INTENT, clickTarget, gamepadIntent, gamepadLook, mergeIntents, steerToTarget, touchInput, type Intent } from "./input";
import { playStep } from "./sound";
import { cutaway } from "./glbKit";
import { interact, refreshPrompt, world as scene } from "./interactions";
import { useWorldStore } from "@/store/world";
import { PLAYER_SCALE, inputToWorld, turnToward, walkState } from "./state";

const WALK = 1.9 * PLAYER_SCALE;
const RUN = 3.9 * PLAYER_SCALE;
const RADIUS = 0.3 * PLAYER_SCALE;
const JUMP_TIME = 0.8;
const JUMP_HEIGHT = 0.9 * PLAYER_SCALE;
/** Ground covered per footfall, for dust and sound. */
const STRIDE = 0.55 * PLAYER_SCALE;

/** Player: keyboard, gamepad, touch stick and click-to-walk; sliding collision; damped third-person camera that stops at walls. */
export function Player({ world, island }: { world: CollisionWorld; island: IslandPlan | null }) {
  const body = useRef<Group>(null);
  const keys = useRef(new Set<string>());
  const camDist = useRef(7 * PLAYER_SCALE);
  const look = useRef(0);
  const stride = useRef(0);
  const steps = useRef(0);
  const time = useRef(0);
  const dragging = useRef(false);
  /** A Space press is remembered until the next frame, so a quick tap on a slow frame is not lost. */
  const jumpQueued = useRef(false);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
      keys.current.add(e.code);
      if (e.code === "Space") jumpQueued.current = true;
      if (e.code === "KeyH" && walkState.jumpT === 0) walkState.emote = "wave";
      if (e.code === "KeyC") walkState.emote = walkState.emote === "sit" ? null : "sit";
      if (e.code === "KeyF" && walkState.jumpT === 0) {
        walkState.emote = "interact";
        interact();
      }
      if (e.code === "KeyV" && !useWorldStore.getState().walk.inside) useWorldStore.getState().setWalk({ aerial: !useWorldStore.getState().walk.aerial });
      if (["Space", "ArrowUp", "ArrowDown"].includes(e.code)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const blur = () => keys.current.clear();
    const pd = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === "CANVAS") dragging.current = true;
    };
    const pu = () => (dragging.current = false);
    const pm = (e: PointerEvent) => {
      if (dragging.current) walkState.yaw -= e.movementX * 0.005;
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

  useFrame((state, rawDt) => {
    const camera = state.camera as PerspectiveCamera;
    const dt = Math.min(rawDt, 0.05); // a long frame must not tunnel through a wall
    time.current += dt;
    const k = keys.current;
    const pad = typeof navigator !== "undefined" && navigator.getGamepads ? [...navigator.getGamepads()].find((p) => p?.connected) : null;
    const keyboard: Intent = {
      ix: (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0),
      iz: (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0),
      run: k.has("ShiftLeft") || k.has("ShiftRight"),
      jump: k.has("Space") || jumpQueued.current,
    };
    jumpQueued.current = false;
    const touch: Intent = touchInput.x || touchInput.y ? { ix: touchInput.x, iz: -touchInput.y, run: touchInput.run, jump: false } : NO_INTENT;
    let intent = mergeIntents(keyboard, gamepadIntent(pad), touch, { ...NO_INTENT, jump: touchInput.jump });
    // Click-to-walk: any manual input cancels it.
    if (clickTarget.x !== null && clickTarget.z !== null) {
      if (Math.hypot(intent.ix, intent.iz) > 0.1) {
        clickTarget.x = clickTarget.z = null;
      } else {
        const s = steerToTarget(walkState.x, walkState.z, clickTarget.x, clickTarget.z, walkState.yaw);
        if (s.arrived) clickTarget.x = clickTarget.z = null;
        else intent = mergeIntents(intent, s.intent);
      }
    }
    const moving = Math.hypot(intent.ix, intent.iz) > 0.05;
    if (moving && walkState.emote) walkState.emote = null; // walking away ends a wave or a sit
    if (walkState.emote === "sit") intent = { ...intent, ix: 0, iz: 0 };

    walkState.yaw += ((k.has("KeyQ") ? 1 : 0) - (k.has("KeyE") ? 1 : 0)) * 1.8 * dt + gamepadLook(pad) * dt;
    walkState.running = intent.run;
    const speed = intent.run ? RUN : WALK;
    const [wx, wz] = inputToWorld(walkState.yaw, intent.ix, intent.iz);
    const a = 1 - Math.exp(-10 * dt);
    walkState.vx += (wx * speed - walkState.vx) * a;
    walkState.vz += (wz * speed - walkState.vz) * a;
    const px = walkState.x;
    const pz = walkState.z;
    const r = resolveMove(world, island, px, pz, walkState.vx * dt, walkState.vz * dt, RADIUS);
    walkState.x = r.x;
    walkState.z = r.z;
    walkState.speed = Math.hypot(r.x - px, r.z - pz) / Math.max(dt, 1e-4);
    if (walkState.speed > 0.3 && Math.hypot(walkState.vx, walkState.vz) > 0.3) walkState.facing = turnToward(walkState.facing, Math.atan2(walkState.vx, walkState.vz), 14 * dt);

    // Jump: a parabola over JUMP_TIME; the animation clip ends it too.
    if (intent.jump && walkState.jumpT === 0 && walkState.emote !== "sit") walkState.jumpT = 1e-3;
    if (walkState.jumpT > 0) {
      walkState.jumpT += dt;
      const t = Math.min(1, walkState.jumpT / JUMP_TIME);
      walkState.y = 4 * JUMP_HEIGHT * t * (1 - t);
      if (t >= 1) {
        walkState.jumpT = 0;
        walkState.y = 0;
        dustQueue.push({ x: walkState.x, z: walkState.z, big: true });
      }
    }

    // Footfalls: dust and a soft sound each stride on the ground.
    if (walkState.speed > 0.5 && walkState.jumpT === 0) {
      stride.current += walkState.speed * dt;
      if (stride.current >= STRIDE) {
        stride.current -= STRIDE;
        steps.current++;
        const side = steps.current % 2 ? 1 : -1;
        dustQueue.push({ x: walkState.x + Math.cos(walkState.facing) * 0.3 * side, z: walkState.z - Math.sin(walkState.facing) * 0.3 * side, big: walkState.running });
        playStep(walkState.running, steps.current);
      }
    }

    if (body.current) {
      body.current.position.set(walkState.x, walkState.y, walkState.z);
      body.current.rotation.y = walkState.facing;
    }

    const aerial = useWorldStore.getState().walk.aerial && !scene.stage;
    // Camera: behind and above, pulled in by walls, a small FOV kick and a gentle sway while running.
    const wantDist = MathUtils.lerp(7, 8.5, walkState.running && walkState.speed > 1 ? 1 : 0) * PLAYER_SCALE;
    const fx = -Math.sin(walkState.yaw);
    const fz = -Math.cos(walkState.yaw);
    const clear = cameraClearance(world, walkState.x, walkState.z, -fx, -fz, wantDist, RADIUS * 2.2, (scene.stage ? 0.9 : 2.5) * PLAYER_SCALE);
    // Pull in fast (never show the inside of a wall), ease back out slowly.
    camDist.current += (clear - camDist.current) * (1 - Math.exp(-(clear < camDist.current ? 18 : 3) * dt));
    const sway = walkState.speed > 1 ? Math.sin(time.current * (walkState.running ? 9 : 6)) * 0.05 * PLAYER_SCALE : 0;
    const rx = Math.cos(walkState.yaw);
    const rz = -Math.sin(walkState.yaw);
    const back = aerial ? 14 * PLAYER_SCALE : camDist.current;
    let tx = walkState.x - fx * back + rx * sway;
    let tz = walkState.z - fz * back + rz * sway;
    if (scene.stage) {
      // Indoors the camera never leaves through the doorway or a side wall.
      const half = scene.stage.bounds.width / 2 - 0.8 * PLAYER_SCALE;
      tz = Math.min(tz, -0.8 * PLAYER_SCALE);
      tx = Math.max(scene.stage.exit.x - half, Math.min(scene.stage.exit.x + half, tx));
    }
    // Aerial view: high and a little behind, looking down at the courier; still walkable, and the streaming rings stay centred on them.
    const baseTy = 4.2 * PLAYER_SCALE * (camDist.current / wantDist * 0.5 + 0.5);
    let ty = aerial ? 34 * PLAYER_SCALE : baseTy;
    // Indoors the camera stays under the ceiling.
    if (scene.stage) ty = Math.min(ty, scene.stage.ceilingY - 0.4 * PLAYER_SCALE);
    const c = scene.snapCamera ? 1 : 1 - Math.exp(-7 * dt);
    scene.snapCamera = false;
    camera.position.x += (tx - camera.position.x) * c;
    camera.position.y += (ty - camera.position.y) * c;
    camera.position.z += (tz - camera.position.z) * c;
    // Look a little ahead of the courier and above them, so the horizon and the hills stay in frame.
    // Holding R tips the view up to the sky (clouds, sun, rays) and lets go back to the usual framing when released.
    look.current += ((keys.current.has("KeyR") && !scene.stage && !aerial ? 1 : 0) - look.current) * (1 - Math.exp(-4 * dt));
    const ahead = aerial ? 0 : 1.6;
    camera.lookAt(walkState.x + fx * ahead * PLAYER_SCALE, (1.3 + look.current * 6) * PLAYER_SCALE + walkState.y * 0.5, walkState.z + fz * ahead * PLAYER_SCALE);
    refreshPrompt();
    cutaway.cam.value.copy(camera.position);
    cutaway.player.value.set(walkState.x, 1.4 * PLAYER_SCALE + walkState.y, walkState.z);
    // No cutaway hole: it carved a visible sphere out of walls. The camera is pulled in by walls instead (cameraClearance).
    cutaway.radius.value = 0;
    const fov = 50 + (walkState.running ? Math.min(1, walkState.speed / RUN) * 8 : 0);
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * (1 - Math.exp(-5 * dt));
      camera.updateProjectionMatrix();
    }
  });

  return (
    <group ref={body}>
      <Suspense fallback={null}>
        <Courier />
      </Suspense>
    </group>
  );
}
