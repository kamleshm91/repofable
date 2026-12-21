import { useWorldStore } from "@/store/world";
import { TOWN } from "../navigation";
import type { Footprint } from "../stream/collision";
import type { CollisionWorld } from "../stream/collision";
import type { DoorSpot } from "./buildingKit";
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
  /** Names for prompts, filled by the scene (file id to base name). */
  names: new Map<string, string>(),
};

/** How close the courier must be to a door, book or exit to use it. */
export const REACH = 3.6 * PLAYER_SCALE;

export type Target = { kind: "door"; fileId: string; label: string } | { kind: "book"; roomId: string; fileId: string; label: string } | { kind: "exit"; label: string };

/** The nearest thing the courier can use right now, or null. */
export function nearestTarget(): Target | null {
  const { x, z } = walkState;
  const st = useWorldStore.getState().walk;
  if (st.entering) return null;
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
  if (t.kind === "door") s.setWalk({ entering: t.fileId, prompt: "Opening…" });
  else if (t.kind === "book") s.focusOn({ kind: "room", id: t.roomId, fileId: t.fileId });
  else leaveBuilding();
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
  world.snapCamera = true;
}

export type { Footprint };
