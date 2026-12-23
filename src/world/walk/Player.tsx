"use client";

import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useRef } from "react";
import { MathUtils, Vector3, type Group, type PerspectiveCamera } from "three";
import type { IslandPlan } from "../island";
import { cameraClearance, resolveMove, type CollisionWorld } from "../stream/collision";
import { Courier } from "./Courier";
import { dustQueue } from "./Dust";
import { FOCUS_HEIGHT, FOV_AERIAL, FOV_FIRST, FOV_THIRD, MOUSE_SENS, PITCH_DEFAULT, SHOULDER, TPV_DIST, TPV_RIDE_DIST, TPV_RUN_DIST, clampLook, clampPitch, clampZoom, eyeRig, nextView, rigHeights, wheelView } from "./cameraRig";
import { NO_INTENT, clickTarget, gamepadIntent, gamepadLook, mergeIntents, steerToTarget, touchInput, type Intent } from "./input";
import { playBell, playCreak, playStep } from "./sound";
import { autoDismount, rideSpecFor, stepRide } from "@/lib/vehicles";
import { isOnIsland } from "../island";
import { ride, dismount } from "./ride";
import { cutaway } from "./glbKit";
import { interact, nearestTarget, refreshPrompt, standUp, world as scene } from "./interactions";
import { useWorldStore } from "@/store/world";
import { PLAYER_SCALE, inputToWorld, reading, turnToward, walkState } from "./state";

const WALK = 1.9 * PLAYER_SCALE;
const RUN = 3.9 * PLAYER_SCALE;
const SEAT_RISE = 0.3;
const RADIUS = 0.3 * PLAYER_SCALE;
const JUMP_TIME = 0.8;
const JUMP_HEIGHT = 0.9 * PLAYER_SCALE;
/** Ground covered per footfall, for dust and sound. */
const STRIDE = 0.55 * PLAYER_SCALE;

/**
 * Player: keyboard, gamepad, touch stick and click-to-walk; sliding collision; the walk camera (D-104): third person over the shoulder
 * (damped, stops at walls), first person from the courier's eyes, or aerial. V cycles them; the wheel zooms and slides into first person.
 */
export function Player({ world, island }: { world: CollisionWorld; island: IslandPlan | null }) {
  const body = useRef<Group>(null);
  const keys = useRef(new Set<string>());
  const camDist = useRef(TPV_DIST * PLAYER_SCALE);
  const pitch = useRef(PITCH_DEFAULT);
  /** First-person look angle (+ up). */
  const look = useRef(0);
  /** Shoulder offset, eased: none while riding (the camera sits square behind the trike). */
  const shoulder = useRef(SHOULDER * PLAYER_SCALE);
  const zoom = useRef(1);
  const rise = useRef(0);
  const stride = useRef(0);
  const steps = useRef(0);
  const time = useRef(0);
  const dragging = useRef(false);
  /** Seconds of the last mouse look and the camera's extra pull-back while riding. */
  const mouseT = useRef(-9);
  const rideCam = useRef(1);
  const rideDust = useRef(0);
  const creakT = useRef(0);
  /** Free camera of photo mode: starts where the walk camera was, then flies on its own. */
  const free = useRef({ active: false, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 50 });
  /** A Space press is remembered until the next frame, so a quick tap on a slow frame is not lost. */
  const jumpQueued = useRef(false);
  // Shot scripts (?debug=1) set the camera's pitch and zoom here, within the same limits as the mouse and wheel.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("debug")) return;
    (window as unknown as { __walkCam: unknown }).__walkCam = {
      set: (p: number, z: number) => ((pitch.current = clampPitch(p)), (zoom.current = clampZoom(z))),
      view: (v: "third" | "first") => useWorldStore.getState().setWalk({ view: v, aerial: false }),
    };
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
      const st = useWorldStore.getState();
      if (st.ui.pause || st.ui.palette || reading.open) return; // overlays and an open book own the keyboard
      keys.current.add(e.code);
      if (st.photo.on) return; // photo mode: the keys steer the free camera only (see useFrame)
      if (e.code === "Space") jumpQueued.current = true;
      if (e.code === "KeyH" && walkState.jumpT === 0) walkState.emote = "wave";
      if (e.code === "KeyC") {
        if (scene.seated) standUp();
        else walkState.emote = walkState.emote === "sit" ? null : "sit";
      }
      if (e.code === "KeyF" && walkState.jumpT === 0) {
        // Mounting and dismounting the tricycle have no courier gesture; everything else waves a hand at the door or the bench.
        const kind = nearestTarget()?.kind;
        if (kind !== "mount" && kind !== "dismount") walkState.emote = "interact";
        interact();
      }
      if (e.code === "KeyB" && ride.on) {
        ride.bell = performance.now() / 1000;
        playBell();
      }
      if (e.code === "KeyV") {
        const w = useWorldStore.getState().walk;
        const next = nextView(w.view, w.aerial, !!w.inside);
        if (next.view === "first") look.current = 0;
        useWorldStore.getState().setWalk(next);
      }
      if (["Space", "ArrowUp", "ArrowDown"].includes(e.code)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const blur = () => keys.current.clear();
    // Like a game: clicking the scene captures the mouse, then moving it turns and tilts the camera with no button held (Esc lets go).
    // Where capture is refused, dragging still turns the camera.
    const pd = (e: PointerEvent) => {
      if (reading.open) return;
      const canvas = e.target as HTMLElement | null;
      if (canvas?.tagName !== "CANVAS") return;
      dragging.current = true;
      if (e.pointerType === "mouse" && !document.pointerLockElement) void Promise.resolve(canvas.requestPointerLock?.()).catch(() => undefined);
    };
    const pu = () => (dragging.current = false);
    const pm = (e: PointerEvent) => {
      if (reading.open) return; // the book has the mouse: moving it does not turn the camera behind the page
      if (!dragging.current && !document.pointerLockElement) return;
      if (useWorldStore.getState().photo.on) {
        free.current.yaw -= e.movementX * MOUSE_SENS;
        free.current.pitch = Math.max(-1.4, Math.min(1.4, free.current.pitch - e.movementY * MOUSE_SENS));
        return;
      }
      walkState.yaw -= e.movementX * MOUSE_SENS;
      mouseT.current = performance.now() / 1000;
      // First person looks up when the mouse goes up; third person raises the camera when it goes down (it looks down more).
      if (useWorldStore.getState().walk.view === "first") look.current = clampLook(look.current - e.movementY * MOUSE_SENS);
      else pitch.current = clampPitch(pitch.current + e.movementY * MOUSE_SENS);
    };
    const wheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement | null)?.tagName !== "CANVAS") return;
      if (useWorldStore.getState().photo.on) free.current.fov = Math.max(18, Math.min(80, free.current.fov + e.deltaY * 0.03));
      else {
        const w = useWorldStore.getState().walk;
        if (w.aerial) return;
        const next = wheelView(w.view, zoom.current, e.deltaY);
        zoom.current = next.zoom;
        if (next.view !== w.view) {
          if (next.view === "first") look.current = 0;
          useWorldStore.getState().setWalk({ view: next.view });
        }
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    window.addEventListener("pointerdown", pd);
    window.addEventListener("pointerup", pu);
    window.addEventListener("pointermove", pm);
    window.addEventListener("wheel", wheel, { passive: true });
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      window.removeEventListener("pointerdown", pd);
      window.removeEventListener("pointerup", pu);
      window.removeEventListener("pointermove", pm);
      window.removeEventListener("wheel", wheel);
    };
  }, []);

  useFrame((state, rawDt) => {
    const camera = state.camera as PerspectiveCamera;
    const dt = Math.min(rawDt, 0.05); // a long frame must not tunnel through a wall
    const st0 = useWorldStore.getState();
    const f = free.current;
    if (st0.photo.on) {
      if (!f.active) {
        // enter photo mode: take over from the walk camera without a jump
        f.active = true;
        f.x = camera.position.x;
        f.y = camera.position.y;
        f.z = camera.position.z;
        const dir = camera.getWorldDirection(new Vector3());
        f.yaw = Math.atan2(-dir.x, -dir.z);
        f.pitch = Math.asin(dir.y);
        f.fov = camera.fov;
      }
      const k = keys.current;
      const sp = (k.has("ShiftLeft") || k.has("ShiftRight") ? 30 : 8) * dt;
      const [fx, fz] = [-Math.sin(f.yaw), -Math.cos(f.yaw)];
      const mv = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
      const st = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
      f.x += (fx * mv + Math.cos(f.yaw) * st) * sp;
      f.z += (fz * mv - Math.sin(f.yaw) * st) * sp;
      f.y = Math.max(0.6, f.y + ((k.has("KeyE") ? 1 : 0) - (k.has("KeyQ") ? 1 : 0)) * sp);
      camera.position.set(f.x, f.y, f.z);
      camera.rotation.order = "YXZ";
      camera.rotation.set(f.pitch, f.yaw, 0);
      if (Math.abs(camera.fov - f.fov) > 0.01) {
        camera.fov = f.fov;
        camera.updateProjectionMatrix();
      }
      return;
    }
    if (f.active) {
      f.active = false;
      camera.rotation.order = "XYZ";
      scene.snapCamera = true;
    }
    time.current += dt;
    // While a book is open the courier stands still: a key held as it opened (its release went to the book) must not keep them walking.
    if (reading.open) {
      keys.current.clear();
      jumpQueued.current = false;
      dragging.current = false;
    }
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
    if (moving && scene.seated) standUp(); // any move key gets you off the bench
    if (moving && walkState.emote) walkState.emote = null; // walking away ends a wave or a sit
    if (walkState.emote === "sit") intent = { ...intent, ix: 0, iz: 0 };

    walkState.yaw += ((k.has("KeyQ") ? 1 : 0) - (k.has("KeyE") ? 1 : 0)) * 1.8 * dt + gamepadLook(pad) * dt;
    walkState.running = intent.run;
    const riding = ride.on && !scene.stage;
    if (ride.on && scene.stage) dismount("door");
    if (riding) {
      // Tricycle: W and S pedal and brake, A and D steer a real arc, Shift pushes to the top speed (sections V2 of the brief).
      const s0 = ride.state;
      // Heading grows from +z toward +x, which is the rider's left, so a right turn (D, ix = +1) is a negative heading change.
      const spec = rideSpecFor(ride.cur.kind);
      const next = stepRide(s0, { throttle: intent.iz, turn: -intent.ix, boost: intent.run }, dt, spec);
      const moved = resolveMove(world, island, s0.x, s0.z, next.x - s0.x, next.z - s0.z, spec.radius);
      // A wall or hedge takes most of the speed (a bump), and the tricycle slides along it.
      if (moved.blocked) next.v *= 0.35;
      next.x = moved.x;
      next.z = moved.z;
      ride.state = next;
      ride.odo += next.v * dt;
      walkState.x = next.x;
      walkState.z = next.z;
      walkState.facing = next.heading;
      walkState.vx = Math.sin(next.heading) * next.v;
      walkState.vz = Math.cos(next.heading) * next.v;
      walkState.speed = Math.abs(next.v);
      walkState.running = false;
      // Dust from the rear wheels, and a creak when the frame is working hard.
      rideDust.current += Math.abs(next.v) * dt;
      if (rideDust.current > 3 && Math.abs(next.v) > 3) {
        rideDust.current = 0;
        dustQueue.push({ x: next.x - Math.sin(next.heading) * 2.4, z: next.z - Math.cos(next.heading) * 2.4, big: Math.abs(next.v) > spec.cruise });
      }
      creakT.current += dt;
      if (creakT.current > 0.9 && Math.abs(next.v) > 5) {
        creakT.current = 0;
        playCreak(Math.abs(next.v) / spec.boost);
      }
      // Doors, stairs and water edges stop the ride. A door only counts when approached slowly or head on into a wall.
      let nearDoor = false;
      for (const d of scene.doors) if (Math.hypot(d.x - next.x, d.z - next.z) < 3.6 && (Math.abs(next.v) < 4 || moved.blocked)) nearDoor = true;
      const ahead = { x: next.x + Math.sin(next.heading) * 6, z: next.z + Math.cos(next.heading) * 6 };
      const reason = autoDismount({ nearDoor, waterAhead: island !== null && next.v > 0.5 && !isOnIsland(island, ahead.x, ahead.z), stairsAhead: false });
      if (reason) {
        next.v = 0;
        dismount(reason);
      }
    } else {
    const speed = intent.run ? RUN : WALK;
    const [wx, wz] = inputToWorld(walkState.yaw, intent.ix, intent.iz);
    const a = 1 - Math.exp(-10 * dt);
    walkState.vx += (wx * speed - walkState.vx) * a;
    walkState.vz += (wz * speed - walkState.vz) * a;
    const px = walkState.x;
    const pz = walkState.z;
    // Seated, the courier is inside the bench's footprint on purpose: no collision push-out.
    const r = scene.seated ? { x: px, z: pz } : resolveMove(world, island, px, pz, walkState.vx * dt, walkState.vz * dt, RADIUS);
    walkState.x = r.x;
    walkState.z = r.z;
    walkState.speed = Math.hypot(r.x - px, r.z - pz) / Math.max(dt, 1e-4);
    if (walkState.speed > 0.3 && Math.hypot(walkState.vx, walkState.vz) > 0.3) walkState.facing = turnToward(walkState.facing, Math.atan2(walkState.vx, walkState.vz), 14 * dt);
    }

    // Jump: a parabola over JUMP_TIME; the animation clip ends it too.
    if (!riding && intent.jump && walkState.jumpT === 0 && walkState.emote !== "sit") walkState.jumpT = 1e-3;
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
    if (!riding && walkState.speed > 0.5 && walkState.jumpT === 0) {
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
      // Seated, the body is raised to the bench seat (the sit clip lowers it a little).
      rise.current += ((scene.seated ? SEAT_RISE * scene.seated.scale / 2.4 * PLAYER_SCALE : 0) - rise.current) * (1 - Math.exp(-12 * dt));
      body.current.position.set(walkState.x, walkState.y + rise.current, walkState.z);
      body.current.rotation.y = walkState.facing;
    }

    const walkUi = useWorldStore.getState().walk;
    const aerial = walkUi.aerial && !scene.stage;
    const first = walkUi.view === "first" && !aerial;
    // The courier is drawn by the tricycle while riding, and not at all from their own eyes.
    if (body.current) body.current.visible = !riding && !first;
    const fov = (first ? FOV_FIRST : aerial ? FOV_AERIAL : FOV_THIRD) + (walkState.running ? Math.min(1, walkState.speed / RUN) * 8 : 0) + (riding ? Math.min(1, walkState.speed / rideSpecFor(ride.cur.kind).boost) * 10 : 0);
    // Riding: the camera swings in behind the tricycle (unless the mouse was just used).
    if (riding && performance.now() / 1000 - mouseT.current > 1.4) walkState.yaw = turnToward(walkState.yaw, ride.state.heading + Math.PI, 2.4 * dt);
    if (first) {
      // First person: at the eyes, no lag (a lagging eye is sickening), a slight head bob while walking. On the trike, from the saddle.
      const bob = !riding && walkState.speed > 1 && walkState.jumpT === 0 ? Math.sin(time.current * (walkState.running ? 13 : 9)) * 0.025 : 0;
      const rig = eyeRig(walkState.x, walkState.z, walkState.y + rise.current, walkState.yaw, look.current, PLAYER_SCALE, bob + (riding ? 0.15 : 0));
      let [ex, ey, ez] = rig.eye;
      if (riding) {
        ex += -Math.sin(walkState.yaw) * 0.3 * PLAYER_SCALE;
        ez += -Math.cos(walkState.yaw) * 0.3 * PLAYER_SCALE;
      }
      if (scene.stage) ey = Math.min(ey, scene.stage.ceilingY - 0.4 * PLAYER_SCALE);
      camera.position.set(ex, ey, ez);
      camera.lookAt(rig.target[0] + ex - rig.eye[0], rig.target[1] + ey - rig.eye[1], rig.target[2] + ez - rig.eye[2]);
      camDist.current = 1.5 * PLAYER_SCALE; // coming back out to third person eases out from close by
      scene.snapCamera = false;
    } else {
    // Third person: behind, a little over the right shoulder, pulled in by walls, a small FOV kick and a gentle sway while running.
    // Riding it sits square behind the trike and pulls back a little with speed.
    rideCam.current += ((riding ? 1 + Math.min(0.35, walkState.speed / rideSpecFor(ride.cur.kind).boost) * 0.5 : 1) - rideCam.current) * (1 - Math.exp(-3 * dt));
    const base = riding ? TPV_RIDE_DIST : MathUtils.lerp(TPV_DIST, TPV_RUN_DIST, walkState.running && walkState.speed > 1 ? 1 : 0);
    const wantDist = base * PLAYER_SCALE * (scene.stage ? 1 : zoom.current) * rideCam.current;
    const fx = -Math.sin(walkState.yaw);
    const fz = -Math.cos(walkState.yaw);
    const rx = Math.cos(walkState.yaw);
    const rz = -Math.sin(walkState.yaw);
    shoulder.current += ((riding || aerial ? 0 : SHOULDER * PLAYER_SCALE) - shoulder.current) * (1 - Math.exp(-4 * dt));
    const ox = walkState.x + rx * shoulder.current;
    const oz = walkState.z + rz * shoulder.current;
    const clear = cameraClearance(world, ox, oz, -fx, -fz, wantDist, RADIUS * 2.2, (scene.stage ? 0.9 : 1.6) * PLAYER_SCALE);
    // Pull in fast (never show the inside of a wall), ease back out slowly.
    camDist.current += (clear - camDist.current) * (1 - Math.exp(-(clear < camDist.current ? 18 : 3) * dt));
    const sway = walkState.speed > 1 ? Math.sin(time.current * (walkState.running ? 9 : 6)) * 0.04 * PLAYER_SCALE : 0;
    const back = aerial ? 14 * PLAYER_SCALE : camDist.current;
    let tx = ox - fx * back + rx * sway;
    let tz = oz - fz * back + rz * sway;
    if (scene.stage) {
      // Indoors the camera never leaves through the doorway or a side wall.
      const half = scene.stage.bounds.width / 2 - 0.8 * PLAYER_SCALE;
      tz = Math.min(tz, -0.8 * PLAYER_SCALE);
      tx = Math.max(scene.stage.exit.x - half, Math.min(scene.stage.exit.x + half, tx));
    }
    // Aerial view: high and a little behind, looking down at the courier; still walkable, and the streaming rings stay centred on them.
    // On the ground the mouse pitch picks the camera height on a sphere around the look-at point (focus ahead of the courier).
    const ahead = aerial ? 0 : 1.1;
    const focusY = FOCUS_HEIGHT * PLAYER_SCALE + walkState.y * 0.5;
    const rig = rigHeights(pitch.current, camDist.current + ahead * PLAYER_SCALE, focusY, 0.5 * PLAYER_SCALE, PLAYER_SCALE);
    let ty = aerial ? 34 * PLAYER_SCALE : rig.camY;
    // Indoors the camera stays under the ceiling.
    if (scene.stage) ty = Math.min(ty, scene.stage.ceilingY - 0.4 * PLAYER_SCALE);
    const c = scene.snapCamera ? 1 : 1 - Math.exp(-9 * dt);
    scene.snapCamera = false;
    camera.position.x += (tx - camera.position.x) * c;
    camera.position.y += (ty - camera.position.y) * c;
    camera.position.z += (tz - camera.position.z) * c;
    // Look a little ahead of the courier (beside them, over the shoulder) and above them, so the horizon and the hills stay in frame.
    camera.lookAt(ox + fx * ahead * PLAYER_SCALE, aerial ? focusY : rig.lookY, oz + fz * ahead * PLAYER_SCALE);
    }
    refreshPrompt();
    cutaway.cam.value.copy(camera.position);
    cutaway.player.value.set(walkState.x, 1.4 * PLAYER_SCALE + walkState.y, walkState.z);
    // No cutaway hole: it carved a visible sphere out of walls. The camera is pulled in by walls instead (cameraClearance).
    cutaway.radius.value = 0;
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
