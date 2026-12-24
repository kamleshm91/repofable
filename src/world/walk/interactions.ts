import { useWorldStore } from "@/store/world";
import { TOWN } from "../navigation";
import type { Footprint } from "../stream/collision";
import type { CollisionWorld } from "../stream/collision";
import type { DoorSpot } from "./buildingKit";
import { nearestSeat, type Seat } from "./bench";
import { dismount, mountVehicle, ride, deliver, type MountPick } from "./ride";
import { fleetHandle } from "./vehicles/Fleet";
import { PLAYER_SCALE, walkState } from "./state";
import { feedLabel, feeding, startFeed, type Food } from "./feeding";
import { herdHandle } from "./herd";
import { playCoin, playMunch, playPluck, playPour } from "./sound";
import { callAt } from "../economy";
import { nextParcels, purse, told, wallet } from "./wallet";
import { nearestBed, startWatering, watering, type FlowerBed } from "./watering";
import type { Stage } from "./walkInterior";
import { FRUIT_NAME, nearestFruit, orchard, pickFruit, type Fruit } from "../fruit";
import { shopAt, type Shop } from "../shops";
import { SHOP_REACH_FACTOR, shopping } from "./shopping";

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
  /** Street addresses for the door prompt (D-097): file id to "12 Mill Lane". */
  addresses: new Map<string, string>(),
};

/** "Enter app.py · 12 Mill Lane": the file, then where it is. */
export const doorLabel = (name: string, address?: string): string => (address ? `Enter ${name} · ${address}` : `Enter ${name}`);

/** How close the courier must be to a door, book or exit to use it. */
export const REACH = 3.6 * PLAYER_SCALE;

/** How close to a bench's centre the courier must be to sit. */
export const SIT_REACH = 2.2 * PLAYER_SCALE;

/** How close to the parked tricycle the courier must be to climb on. */
export const MOUNT_REACH = 3.2 * PLAYER_SCALE;

/** How close to an animal the courier must be to feed it (centre to centre: the walk world's animals are about 2.4 across). */
export const FEED_REACH = 2.8 * PLAYER_SCALE;

/** How close to a flowerbed's edge the courier must be to water it. */
export const WATER_REACH = 1.6 * PLAYER_SCALE;

/** How close (on the ground) to a fruit the courier must be to pick it, and how high up they can reach (D-118). */
export const PICK_REACH = 1.5 * PLAYER_SCALE;
export const PICK_TOP = 1.75 * PLAYER_SCALE;

/** How close to a shop's front (its counter) the courier must stand to be served (D-121). */
export const SHOP_REACH = SHOP_REACH_FACTOR * PLAYER_SCALE;

export type Target = { kind: "shop"; shop: Shop; label: string } | { kind: "pick"; fruit: Fruit; label: string } | { kind: "water"; bed: FlowerBed; label: string } | { kind: "mount"; label: string; pick: MountPick } | { kind: "dismount"; label: string } | { kind: "sit"; seat: Seat; label: string } | { kind: "stand"; label: string } | { kind: "door"; fileId: string; label: string } | { kind: "book"; roomId: string; fileId: string; label: string } | { kind: "exit"; label: string } | { kind: "feed"; id: string; food: Food; x: number; z: number; size: number; label: string };

const KIND_NAME: Record<string, string> = { "market-trike": "market trike", "donkey-cart": "donkey cart", "horse-wagon": "horse wagon", stagecoach: "stagecoach", handcart: "handcart", bicycle: "bicycle", scooter: "scooter" };

/** The closest rideable vehicle within reach of a point, from the courier's own, the ones left standing and the street's. */
function nearestMount(x: number, z: number): { d: number; label: string; pick: MountPick } | null {
  let best: { d: number; label: string; pick: MountPick } | null = null;
  const consider = (d: number, label: string, pick: MountPick) => {
    if (!best || d < best.d) best = { d, label, pick };
  };
  const name = (kind: string, id: string) => (id === "courier" ? "the delivery trike" : `the ${KIND_NAME[kind] ?? kind}`);
  consider(Math.hypot(ride.parked.x - x, ride.parked.z - z), `Ride ${name(ride.cur.kind, ride.cur.id)}`, { from: "cur" });
  ride.stash.forEach((v, index) => consider(Math.hypot(v.x - x, v.z - z), `Ride ${name(v.kind, v.id)}`, { from: "stash", index }));
  const f = fleetHandle.current?.nearest(x, z, MOUNT_REACH * 1.5);
  if (f) consider(Math.hypot(f.x - x, f.z - z), `Ride the ${KIND_NAME[f.kind] ?? f.kind}`, { from: "fleet", ...f });
  const b = best as { d: number; label: string; pick: MountPick } | null;
  return b && b.d < (b.pick.from === "fleet" ? MOUNT_REACH * 1.5 : MOUNT_REACH) ? b : null;
}

/** The nearest thing the courier can use right now, or null. */
export function nearestTarget(): Target | null {
  const { x, z } = walkState;
  const st = useWorldStore.getState().walk;
  if (st.entering) return null;
  if (ride.on) return { kind: "dismount", label: "Hop off" };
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
      best = { kind: "door", fileId: d.fileId, label: doorLabel(world.names.get(d.fileId) ?? "building", world.addresses.get(d.fileId)) };
    }
  }
  // A shop's counter (D-121): standing in front of a stall, kiosk or cart, the courier is there to be served, even with a scooter parked
  // beside it.
  const shop = st.inside ? null : shopAt(shopping.shops, x, z, Math.min(bd, SHOP_REACH));
  if (shop) return { kind: "shop", shop, label: `Shop at ${shop.label}` };
  // Any vehicle in reach can be ridden: the courier's own, ones left standing earlier, and traffic or parked set dressing on the street.
  if (!useWorldStore.getState().walk.inside) {
    const pick = nearestMount(x, z);
    if (pick && pick.d < bd) return { kind: "mount", label: pick.label, pick: pick.pick };
  }
  // A hungry animal within reach, nearer than any door (D-106).
  const pet = st.inside ? null : herdHandle.current?.nearestHungry(x, z, Math.min(bd, FEED_REACH), feeding.now);
  if (pet) return { kind: "feed", id: pet.animal.id, food: pet.food, x: pet.x, z: pet.z, size: pet.size, label: feedLabel(pet.food) };
  // A flowerbed that wants water (D-110); a bench right beside it still wins, so sitting is never blocked by planting.
  const bench = nearestSeat(world.seats, x, z, Math.min(bd, SIT_REACH * 0.6));
  if (bench) return { kind: "sit", seat: bench, label: "Sit on the bench" };
  // Ripe fruit within arm's reach (D-118): nearer than a bed to water, as the courier stands right under the tree to pick it.
  const fruit = st.inside ? null : nearestFruit(orchard.index, x, z, Math.min(bd, PICK_REACH), PICK_TOP, orchard.now);
  if (fruit) return { kind: "pick", fruit, label: fruit.kind === "coconut" ? `Shake down ${FRUIT_NAME.coconut}` : `Pick ${FRUIT_NAME[fruit.kind]}` };
  const bed = st.inside ? null : nearestBed(watering.index, x, z, Math.min(bd, WATER_REACH), watering.now);
  if (bed) return { kind: "water", bed, label: "Water the flowers" };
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
  if (t.kind === "mount") mountVehicle(t.pick, (id) => fleetHandle.current?.claim(id));
  else if (t.kind === "dismount") dismount("manual");
  else if (t.kind === "sit") sitOn(t.seat);
  else if (t.kind === "stand") standUp();
  else if (t.kind === "door") {
    // A call at the house (D-122): a parcel for it is paid for; otherwise the residents tip, now and then.
    const name = world.names.get(t.fileId) ?? "the house";
    const paid = callAt(wallet(), t.fileId, purse.bytes.get(t.fileId) ?? 0, orchard.now, ride.parcels.includes(t.fileId));
    if (paid) {
      told(paid.coins, paid.why === "parcel" ? `Parcel delivered to ${name}` : `Tip from ${name}`);
      playCoin(paid.why === "parcel");
    }
    deliver(t.fileId);
    // The basket empty: the next round of parcels, further across town.
    if (paid?.why === "parcel" && ride.parcels.length === 0) {
      ride.parcels = nextParcels();
      ride.parcelVersion++;
      if (ride.parcels.length) told(0, `New parcels for ${ride.parcels.map((f) => world.names.get(f) ?? f).join(", ")}`);
    }
    s.setWalk({ entering: t.fileId, prompt: "Opening…" });
  }
  else if (t.kind === "book") s.focusOn({ kind: "room", id: t.roomId, fileId: t.fileId });
  else if (t.kind === "feed") {
    // The animal stops and turns to the courier; the courier turns to it and holds out the food (the "interact" gesture).
    const { x, z } = walkState;
    if (startFeed(t.id, t.food, feeding.now, Math.atan2(x - t.x, z - t.z), { x: t.x, z: t.z, size: t.size })) {
      walkState.facing = Math.atan2(t.x - x, t.z - z);
      playMunch();
    }
  }
  else if (t.kind === "shop") {
    // Opens the menu (ShopMenu); the courier turns to the counter and stops.
    walkState.facing = Math.atan2(t.shop.x - walkState.x, t.shop.z - walkState.z);
    walkState.vx = walkState.vz = 0;
    useWorldStore.getState().setWalk({ shop: t.shop.id });
    playPluck();
  }
  else if (t.kind === "pick") {
    const { x, z } = walkState;
    if (pickFruit(t.fruit, orchard.now)) {
      // Into the courier's basket, to eat or to sell (D-122).
      const w = wallet();
      w.fruit[t.fruit.kind] = (w.fruit[t.fruit.kind] ?? 0) + 1;
      told(0, "");
      walkState.facing = Math.atan2(t.fruit.x - x, t.fruit.z - z);
      walkState.vx = walkState.vz = 0;
      playPluck();
    }
  }
  else if (t.kind === "water") {
    const { x, z } = walkState;
    if (startWatering(t.bed, watering.now, x, z)) {
      walkState.facing = Math.atan2(t.bed.x - x, t.bed.z - z);
      walkState.vx = walkState.vz = 0;
      playPour();
    }
  }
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
