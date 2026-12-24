import { Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshToonMaterial, Quaternion, Vector3 } from "three";
import { propPath } from "../assets";
import { animalPose, carriedBy, gaitRate, walkerLeg, type Animal } from "../life";
import { CARRY_KINDS, type CarryKind } from "../goods";
import { toonGradient } from "../materials";
import { KEEPS_COLOUR, carryGeometry } from "./goodsModels";
import { commit, createBatch, createTintMaterial, gaitPhase, resolvedGeo, writeInstance } from "./glbKit";
import { world as scene } from "./interactions";
import { PLAYER_SCALE, walkState } from "./state";
import { FEED_TIME, FOLLOWS, feedClock, feeding, foodFor, freeSlot, hungry, startOuting, stepOuting, trailPush, type Food } from "./feeding";

/** How far from the player townspeople are drawn, and how often the nearest are picked again (seconds). */
export const FOLK_RADIUS = 170;
const RESELECT = 0.5;

/** The townspeople being drawn right now (D-096): traffic gives way to these, the ones you can see. */
export const drawnFolk: { list: Animal[] } = { list: [] };

/**
 * Townspeople who are not in the town's plan (D-105): drivers walking off after losing their vehicle, and people walking to a parked
 * vehicle or home from one. Written by the traffic (Fleet), drawn by the herd with the planned townspeople; `version` bumps on change.
 */
export const streetFolk: { list: Animal[]; version: number } = { list: [], version: 0 };

export const SPECIES = ["sheep", "cow", "dog", "cat", "chicken", "villager-a", "villager-b", "villager-c", "villager-d"] as const;
type Species = (typeof SPECIES)[number];
/** Species that borrow another species' model (none now: cattle have their own since D-114). */
const MODEL: Partial<Record<Species, string>> = {};
const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);

/** The running herd, so the courier's interactions can find an animal to feed (set by `build`). */
export const herdHandle: { current: Herd | null } = { current: null };
const FRONT = new Vector3(0, 0, 1);
/** Height of the bench model's seat top, in model units (blender/scripts/nature.py `bench`). */
const BENCH_SEAT = 0.41;
/** How far forward of the bench's centre line a sitter's body stands (world units): the bench's back slats face the seat about 0.3 behind it. */
const SIT_FORWARD = 0.12;
/** Species size relative to the courier model's scale. */
const SIZE: Record<Species, number> = { sheep: 1.15, cow: 1.3, dog: 1.0, cat: 1.0, chicken: 1.0, "villager-a": 1.0, "villager-b": 1.0, "villager-c": 1.0, "villager-d": 1.0 };
/** Where a customer holds what they bought (D-121), in the townsperson model's units: in front of the chest, both hands on it. */
export const CARRY_AT = { y: 0.8, forward: 0.24 } as const;

/**
 * The walk scene's creatures: one InstancedMesh per species, repositioned each frame from `animalPose` (a pure function of time). Plain
 * class so the frame loop stays out of React. Animals are all drawn; townspeople are streamed (D-096): a town plans all its residents,
 * and twice a second the herd picks the `folkCap` nearest the player (within FOLK_RADIUS) to draw, so a big town costs no more per frame
 * than a small one and is just as lively where you stand.
 */
/** Draws the first `n` carried goods of a kind (written this frame). */
function showCarry(mesh: InstancedMesh, n: number) {
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

export class Herd {
  private groups = new Map<Species, { mesh: InstancedMesh; list: Animal[]; slots: Animal[]; streamed: boolean }>();
  private folk: Animal[] = [];
  private folkCap = 0;
  private picked = -Infinity;
  private pickedVersion = -1;
  private material: MeshToonMaterial | null = null;
  /** What customers carry away from the shops (D-121): one instanced mesh per kind, refilled every frame. */
  private carry = new Map<CarryKind, InstancedMesh>();
  private carryMaterial: MeshToonMaterial | null = null;
  /** Who is carrying shopping this frame, and what (for the debug probes). */
  readonly carrying: Array<{ x: number; z: number; heading: number; carry: CarryKind }> = [];
  private c = new Color();
  private walkerMaterial: MeshToonMaterial | null = null;
  private m = new Matrix4();
  private q = new Quaternion();
  private qz = new Quaternion();
  private p = new Vector3();
  private s = new Vector3();

  build(parent: Group, animals: readonly Animal[], folkCap = Infinity) {
    this.dispose();
    this.folk = animals.filter((a) => a.species.startsWith("villager"));
    this.folkCap = Math.min(folkCap, this.folk.length);
    this.picked = -Infinity;
    this.material = createTintMaterial(false, false, "quad");
    // Townspeople get a leg and arm swing in the vertex shader, animals a trot.
    this.walkerMaterial = createTintMaterial(false, false, true);
    for (const sp of SPECIES) {
      const list = animals.filter((a) => a.species === sp);
      const geo = resolvedGeo.get(propPath(MODEL[sp] ?? sp));
      if (!geo || list.length === 0) continue;
      const streamed = sp.startsWith("villager");
      const capacity = streamed ? Math.min(list.length, this.folkCap) : list.length;
      if (capacity === 0) continue;
      const mesh = createBatch(geo, streamed ? this.walkerMaterial : this.material, capacity);
      // Who is standing still this frame, read by the walking shader: townspeople waiting at a crossing, animals eating (D-106).
      mesh.geometry.setAttribute("aStill", new InstancedBufferAttribute(new Float32Array(capacity), 1));
      // How fast each animal's legs step (D-117), read by the trotting shader.
      if (!streamed) mesh.geometry.setAttribute("aRate", new InstancedBufferAttribute(new Float32Array(capacity).fill(1), 1));
      // Townspeople sitting on a bench (D-117), read by the walking shader.
      if (streamed) mesh.geometry.setAttribute("aSit", new InstancedBufferAttribute(new Float32Array(capacity), 1));
      mesh.castShadow = true;
      mesh.raycast = () => null;
      const slots = streamed ? [] : list;
      this.tint(mesh, slots);
      parent.add(mesh);
      this.groups.set(sp, { mesh, list, slots, streamed });
    }
    // Purchases in hand: at most one per townsperson drawn.
    const folkDrawn = Math.min(this.folkCap, this.folk.length) + 32;
    if (folkDrawn > 32) {
      this.carryMaterial = new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() });
      for (const kind of CARRY_KINDS) {
        const mesh = new InstancedMesh(carryGeometry(kind), this.carryMaterial, folkDrawn);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.raycast = () => null;
        mesh.castShadow = true;
        mesh.name = `carry:${kind}`;
        mesh.setColorAt(0, this.c.set("#ffffff"));
        parent.add(mesh);
        this.carry.set(kind, mesh);
      }
    }
    herdHandle.current = this;
  }

  /** The nearest animal within r of a point that can be fed now (not eating, not full), where it stands, and what it eats. */
  nearestHungry(x: number, z: number, r: number, t: number): { animal: Animal; food: Food; x: number; z: number; d: number; size: number } | null {
    let best: { animal: Animal; food: Food; x: number; z: number; d: number; size: number } | null = null;
    for (const [sp, g] of this.groups) {
      if (g.streamed) continue;
      for (const a of g.slots) {
        const e = feeding.entries.get(a.id);
        if (!hungry(e, t)) continue;
        const food = foodFor(a);
        if (!food) continue;
        const p = animalPose(a, feedClock(e, t).tau);
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < (best?.d ?? r)) best = { animal: a, food, x: p.x, z: p.z, d, size: SIZE[sp] * PLAYER_SCALE };
      }
    }
    return best;
  }

  /** Species coats are the instance's wall tint; everything else on the model is fixed color. */
  private tint(mesh: InstancedMesh, slots: readonly Animal[]) {
    slots.forEach((a, i) => writeInstance(mesh, i, this.m.identity(), a.outfit?.[0] ?? a.color, a.outfit?.[1] ?? a.color, a.outfit?.[2] ?? a.color));
    commit(mesh, slots.length);
  }

  /** Picks the townspeople to draw: the nearest to the player (or to the door they went in by), up to the cap. */
  private pick(t: number) {
    this.picked = t;
    const px = scene.stage ? scene.outside.x : walkState.x;
    const pz = scene.stage ? scene.outside.z : walkState.z;
    const near: Array<{ a: Animal; d: number }> = [];
    this.pickedVersion = streetFolk.version;
    // People on the move with a vehicle are always drawn first: they are why something just happened in front of the player.
    for (const a of streetFolk.list) {
      const p = animalPose(a, t);
      const d = Math.hypot(p.x - px, p.z - pz);
      if (d < FOLK_RADIUS) near.push({ a, d: -1 / (1 + d) });
    }
    for (const a of this.folk) {
      const p = animalPose(a, t);
      const d = Math.hypot(p.x - px, p.z - pz);
      if (d < FOLK_RADIUS) near.push({ a, d });
    }
    near.sort((p, q) => p.d - q.d);
    const chosen = near.slice(0, this.folkCap).map((n) => n.a);
    drawnFolk.list = chosen;
    const streamedGroups = [...this.groups.entries()].filter(([, g]) => g.streamed);
    // A walker from the traffic may wear a species this town has no townspeople of: drawn as the first one it has.
    const speciesOf = (a: Animal) => (this.groups.get(a.species)?.streamed ? a.species : streamedGroups[0]?.[0]);
    for (const [sp, g] of streamedGroups) {
      const cap = g.mesh.instanceMatrix.count;
      const next = chosen.filter((a) => speciesOf(a) === sp).slice(0, cap);
      if (next.length === g.slots.length && next.every((a, i) => a === g.slots[i])) continue;
      // Keep those already drawn in their slots, so their tint is not rewritten; newcomers fill the rest.
      const keep = g.slots.filter((a) => next.includes(a));
      const added = next.filter((a) => !keep.includes(a));
      g.slots = [...keep, ...added];
      this.tint(g.mesh, g.slots);
    }
  }

  frame(t: number) {
    gaitPhase.value = t * 6;
    // Clamped like the courier's step (Player), so on a slow frame both slow down together.
    const dt = Math.min(Math.max(t - feeding.now, 0), 0.05);
    feeding.now = t;
    // Followers walk in the courier's footsteps (D-107); indoors the courier is at the door they went in by, and that is where they wait.
    const head = scene.stage ? scene.outside : walkState;
    if (!scene.stage && feeding.entries.size) trailPush(feeding.trail, walkState.x, walkState.z);
    if ((this.folk.length || streetFolk.list.length) && (t - this.picked > RESELECT || t < this.picked || this.pickedVersion !== streetFolk.version)) this.pick(t);
    const carried = new Map<CarryKind, number>();
    this.carrying.length = 0;
    for (const [sp, { mesh, slots: list }] of this.groups) {
      const size = SIZE[sp] * PLAYER_SCALE;
      const still = mesh.geometry.getAttribute("aStill") as InstancedBufferAttribute | undefined;
      const sitAttr = mesh.geometry.getAttribute("aSit") as InstancedBufferAttribute | undefined;
      const rateAttr = mesh.geometry.getAttribute("aRate") as InstancedBufferAttribute | undefined;
      list.forEach((a, i) => {
        // A fed animal's clock stands still while it eats (D-106); townspeople are never fed.
        const fed = a.outfit === undefined ? feeding.entries.get(a.id) : undefined;
        const clock = feedClock(fed, t);
        let pose = animalPose(a, clock.tau);
        // At an end of an errand (D-121): indoors at home (not drawn), or at a shop's counter, facing it.
        const leg = a.ends ? walkerLeg(a, t) : null;
        const end = leg && leg.at !== null ? a.ends![leg.at] : null;
        if (end?.indoors) {
          mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
          return;
        }
        if (end?.face !== undefined) pose = { ...pose, heading: end.face };
        // After the meal it walks with the courier, then back along its own steps to its path (D-107). Its clock is stopped all along,
        // so `pose` is the spot it left from.
        // Only dogs and cats come along (D-117); any other animal is done when the meal is.
        if (fed && fed.end === undefined && t >= fed.t0 + FEED_TIME && !FOLLOWS.has(a.species)) fed.end = t;
        if (fed && fed.end === undefined && t >= fed.t0 + FEED_TIME) {
          const o = fed.outing ?? startOuting(fed, pose.x, pose.z, freeSlot(feeding.entries.values()));
          if (stepOuting(o, pose, head, feeding.trail, t, dt)) {
            fed.end = t;
            fed.outing = undefined;
          } else pose = { x: o.x, z: o.z, heading: o.heading, moving: o.moving };
          fed.x = pose.x;
          fed.z = pose.z;
        }
        const moving = pose.moving !== false && !clock.eating;
        // Walking with the courier, a fed animal keeps up at a trot; otherwise its own pace sets its stride.
        const rate = fed?.outing ? 1.1 : gaitRate(a.speed);
        if (rateAttr && Math.abs(rateAttr.getX(i) - rate) > 1e-3) {
          rateAttr.setX(i, rate);
          rateAttr.needsUpdate = true;
        }
        if (still && still.getX(i) !== (moving ? 0 : 1)) {
          still.setX(i, moving ? 0 : 1);
          still.needsUpdate = true;
        }
        // A stroller paused at a bench end of their route sits on it (D-117).
        const seat = !moving && a.seats ? a.seats.find((st) => st && Math.hypot(st.x - pose.x, st.z - pose.z) < 0.1) ?? null : null;
        if (sitAttr && sitAttr.getX(i) !== (seat ? 1 : 0)) {
          sitAttr.setX(i, seat ? 1 : 0);
          sitAttr.needsUpdate = true;
        }
        if (seat) {
          const k = size * (0.9 + (a.scale - 1.1) * 0.15);
          this.q.setFromAxisAngle(UP, seat.heading);
          // The seat of the trousers (y 0.5 on the model) on the bench's seat (0.41 up the bench model, drawn at PLAYER_SCALE), the body a
          // little forward of the seat's middle so the back rests on the backrest's slats instead of sinking into them (D-119).
          this.p.set(seat.x + Math.sin(seat.heading) * SIT_FORWARD, BENCH_SEAT * PLAYER_SCALE - 0.5 * k, seat.z + Math.cos(seat.heading) * SIT_FORWARD);
          this.m.compose(this.p, this.q, this.s.setScalar(k));
          mesh.setMatrixAt(i, this.m);
          return;
        }
        const step = moving ? t * a.speed * (a.outfit ? 4 : 5) + i : i;
        // A slight sway and a small bob in time with the steps (the legs do the walking, in the shader), not a hop.
        const person = a.outfit !== undefined;
        let hop = 0;
        if (fed && clock.eating) {
          // Eating: turned to the courier, head down to the food and nodding as it chews, and a little hop of thanks at the end.
          this.q.setFromAxisAngle(UP, fed.face);
          const nod = clock.u < 0.82 ? 0.22 + Math.sin(t * 9) * 0.07 : 0;
          this.qz.setFromAxisAngle(RIGHT, nod);
          this.q.multiply(this.qz);
          if (clock.u >= 0.82) hop = Math.sin(((clock.u - 0.82) / 0.18) * Math.PI) * 0.35;
          fed.x = pose.x;
          fed.z = pose.z;
          fed.size = size;
        } else {
          this.q.setFromAxisAngle(UP, pose.heading);
          // People sway and bob a little; animals waddle and hop more.
          this.qz.setFromAxisAngle(FRONT, Math.sin(step) * (person ? 0.04 : 0.05));
          this.q.multiply(this.qz);
        }
        this.p.set(pose.x, (moving ? Math.abs(Math.sin(step)) * (person ? 0.02 : 0.025) : hop) * size, pose.z);
        const k = size * (0.9 + (a.scale - 1.1) * 0.15);
        this.m.compose(this.p, this.q, this.s.setScalar(k));
        mesh.setMatrixAt(i, this.m);
        // What they bought, held in front of them (D-121).
        const goods = a.ends ? carriedBy(a, t) : null;
        const cm = goods ? this.carry.get(goods.carry) : undefined;
        if (goods && cm) {
          const n = carried.get(goods.carry) ?? 0;
          if (n < cm.instanceMatrix.count) {
            this.q.setFromAxisAngle(UP, pose.heading);
            this.p.set(pose.x + Math.sin(pose.heading) * CARRY_AT.forward * k, this.p.y + CARRY_AT.y * k, pose.z + Math.cos(pose.heading) * CARRY_AT.forward * k);
            this.m.compose(this.p, this.q, this.s.setScalar(k));
            cm.setMatrixAt(n, this.m);
            cm.setColorAt(n, this.c.set(KEEPS_COLOUR.has(goods.carry) ? "#ffffff" : goods.color));
            carried.set(goods.carry, n + 1);
            this.carrying.push({ x: pose.x, z: pose.z, heading: pose.heading, carry: goods.carry });
          }
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const [kind, cm] of this.carry) showCarry(cm, carried.get(kind) ?? 0);
  }

  dispose() {
    for (const { mesh } of this.groups.values()) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.groups.clear();
    for (const cm of this.carry.values()) {
      cm.removeFromParent();
      cm.geometry.dispose();
      cm.dispose();
    }
    this.carry.clear();
    this.carryMaterial?.dispose();
    this.carryMaterial = null;
    if (herdHandle.current === this) herdHandle.current = null;
    this.folk = [];
    drawnFolk.list = [];
    this.material?.dispose();
    this.material = null;
    this.walkerMaterial?.dispose();
    this.walkerMaterial = null;
  }
}
