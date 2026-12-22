import { useWorldStore } from "@/store/world";
import { TOWN } from "../navigation";
import type { Footprint } from "../stream/collision";
import type { CollisionWorld } from "../stream/collision";
import type { DoorSpot } from "./buildingKit";
import { nearestSeat, type Seat } from "./bench";
import { dismount, mountTrike, ride, deliver } from "./ride";
import { PLAYER_SCALE, walkState } from "./state";
import type { Stage } from "./walkInterior";

/** Module state shared by the player, the buildings and the interior: plain data, written outside React's render. */
export const world = {
  /** Doors of the buildings currently drawn in detail. */
  doors: [] as DoorSpot[],
  /** The open interior, when the courier is inside. */
  stage: null as Stage | null,
  stageWorld: null as CollisionWorld | null,
  /** Where the courier stood outside, to come back to. */
  outside: { x: 0, z: 0, yaw: 0 },
  /** Set when the player was moved by a teleport: the camera snaps instead of swooping. */
  snapCamera: false,
  /** Benches in the streets and the square. */
  seats: [] as Seat[],
  /** The bench the courier is sitting on, if any. */
  seated: null as Seat | null,
  /** Names for prompts, filled by the scene (file id to base name). */
  names: new Map<string, string>(),
};

/** How close the courier must be to a door, book or exit to use it. */
export const REACH = 3.6 * PLAYER_SCALE;

/** How close to a bench's centre the courier must be to sit. */
export const SIT_REACH = 2.2 * PLAYER_SCALE;

/** How close to the parked tricycle the courier must be to climb on. */
export const MOUNT_REACH = 3.2 * PLAYER_SCALE;

export type Target = { kind: "mount"; label: string } | { kind: "dismount"; label: string } | { kind: "sit"; seat: Seat; label: string } | { kind: "stand"; label: string } | { kind: "door"; fileId: string; label: string } | { kind: "book"; roomId: string; fileId: string; label: string } | { kind: "exit"; label: string };

/** The nearest thing the courier can use right now, or null. */
export function nearestTarget(): Target | null {
  const { x, z } = walkState;
  const st = useWorldStore.getState().walk;
  if (st.entering) return null;
  if (ride.on) return { kind: "dismount", label: "Hop off the trike" };
  if (world.seated) return { kind: "stand", label: "Stand up" };
  if (st.inside && world.stage) {
    let best: Target | null = null;
    let bd = REACH;
    for (const b of world.stage.books) {
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bd) {
        bd = d;
        best = { kind: "book", roomId: b.roomId, fileId: st.inside, label: `Read ${b.name}` };
      }
    }
    if (best) return best;
    if (Math.hypot(world.stage.exit.x - x, world.stage.exit.z - z) < REACH) return { kind: "exit", label: "Leave the building" };
    return null;
  }
  let best: Target | null = null;
  let bd = REACH;
  for (const d of world.doors) {
    const dist = Math.hypot(d.x - x, d.z - z);
    if (dist < bd) {
      bd = dist;
      best = { kind: "door", fileId: d.fileId, label: `Enter ${world.names.get(d.fileId) ?? "building"}` };
    }
  }
  // The parked tricycle wins when it is nearer than any door or bench.
  const dTrike = Math.hypot(ride.parked.x - x, ride.parked.z - z);
  if (dTrike < MOUNT_REACH && dTrike < bd && !useWorldStore.getState().walk.inside) return { kind: "mount", label: "Ride the delivery trike" };
  const seat = nearestSeat(world.seats, x, z, Math.min(bd, SIT_REACH));
  if (seat) return { kind: "sit", seat, label: "Sit on the bench" };
  return best;
}

/** Keeps the HUD prompt in step with the nearest target; touches the store only when the text changes. */
export function refreshPrompt() {
  const t = nearestTarget();
  const label = t?.label ?? null;
  if (useWorldStore.getState().walk.prompt !== label) useWorldStore.getState().setWalk({ prompt: label });
}

/** Does what the nearest target offers: open a building, read a book, or leave. */
export function interact() {
  const t = nearestTarget();
  if (!t) return;
  const s = useWorldStore.getState();
  if (t.kind === "mount") mountTrike();
  else if (t.kind === "dismount") dismount("manual");
  else if (t.kind === "sit") sitOn(t.seat);
  else if (t.kind === "stand") standUp();
  else if (t.kind === "door") {
    deliver(t.fileId);
    s.setWalk({ entering: t.fileId, prompt: "Opening…" });
  }
  else if (t.kind === "book") s.focusOn({ kind: "room", id: t.roomId, fileId: t.fileId });
  else leaveBuilding();
}

/** Sits the courier on a bench, facing the way the seat faces. */
export function sitOn(seat: Seat) {
  world.seated = seat;
  walkState.x = seat.x;
  walkState.z = seat.z;
  walkState.vx = walkState.vz = 0;
  walkState.facing = seat.rotationY;
  // The camera swings round to look the same way as the sitter (forward at yaw is (-sin, -cos)).
  walkState.yaw = seat.rotationY + Math.PI;
  walkState.emote = "sit";
}

/** Stands the courier up at the point in front of the bench. */
export function standUp() {
  const seat = world.seated;
  if (!seat) return;
  world.seated = null;
  walkState.x = seat.standX;
  walkState.z = seat.standZ;
  walkState.vx = walkState.vz = 0;
  walkState.emote = null;
}

/** Puts the courier back where they stood before going in. */
export function leaveBuilding() {
  const s = useWorldStore.getState();
  if (!s.walk.inside) return;
  walkState.x = world.outside.x;
  walkState.z = world.outside.z;
  walkState.yaw = world.outside.yaw;
  walkState.facing = world.outside.yaw + Math.PI;
  walkState.vx = walkState.vz = 0;
  world.stage = null;
  world.stageWorld = null;
  world.seated = null;
  world.snapCamera = true;
  s.focusOn(TOWN);
  s.setWalk({ inside: null, entering: null, prompt: null });
}

/** Moves the courier to a spot facing a direction, and snaps the camera there. */
export function teleportTo(x: number, z: number, yaw: number) {
  walkState.x = x;
  walkState.z = z;
  walkState.yaw = yaw;
  // Face the way the camera looks (the model's front is +Z, and forward at yaw is (-sin, -cos)).
  walkState.facing = yaw + Math.PI;
  walkState.vx = walkState.vz = 0;
  walkState.emote = null;
  world.seated = null;
  world.snapCamera = true;
}

export type { Footprint };
