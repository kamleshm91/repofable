import { Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshToonMaterial, Quaternion, Vector3 } from "three";
import { propPath } from "../assets";
import { animalPose, type Animal } from "../life";
import { commit, createBatch, createTintMaterial, gaitPhase, resolvedGeo, writeInstance } from "./glbKit";
import { world as scene } from "./interactions";
import { PLAYER_SCALE, walkState } from "./state";

/** How far from the player townspeople are drawn, and how often the nearest are picked again (seconds). */
export const FOLK_RADIUS = 170;
const RESELECT = 0.5;

/** The townspeople being drawn right now (D-096): traffic gives way to these, the ones you can see. */
export const drawnFolk: { list: Animal[] } = { list: [] };

export const SPECIES = ["sheep", "cow", "dog", "cat", "chicken", "villager-a", "villager-b", "villager-c", "villager-d"] as const;
type Species = (typeof SPECIES)[number];
/** Species that borrow another species' model (cattle are the sheep model, bigger, in cow coats). */
const MODEL: Partial<Record<Species, string>> = { cow: "sheep" };
const UP = new Vector3(0, 1, 0);
const FRONT = new Vector3(0, 0, 1);
/** Species size relative to the courier model's scale. */
const SIZE: Record<Species, number> = { sheep: 1.15, cow: 1.5, dog: 1.0, cat: 1.0, chicken: 1.0, "villager-a": 1.0, "villager-b": 1.0, "villager-c": 1.0, "villager-d": 1.0 };

/**
 * The walk scene's creatures: one InstancedMesh per species, repositioned each frame from `animalPose` (a pure function of time). Plain
 * class so the frame loop stays out of React. Animals are all drawn; townspeople are streamed (D-096): a town plans all its residents,
 * and twice a second the herd picks the `folkCap` nearest the player (within FOLK_RADIUS) to draw, so a big town costs no more per frame
 * than a small one and is just as lively where you stand.
 */
export class Herd {
  private groups = new Map<Species, { mesh: InstancedMesh; list: Animal[]; slots: Animal[]; streamed: boolean }>();
  private folk: Animal[] = [];
  private folkCap = 0;
  private picked = -Infinity;
  private material: MeshToonMaterial | null = null;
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
      // Townspeople: who is standing still this frame (waiting at a crossing), read by the walking shader.
      if (streamed) mesh.geometry.setAttribute("aStill", new InstancedBufferAttribute(new Float32Array(capacity), 1));
      mesh.castShadow = true;
      mesh.raycast = () => null;
      const slots = streamed ? [] : list;
      this.tint(mesh, slots);
      parent.add(mesh);
      this.groups.set(sp, { mesh, list, slots, streamed });
    }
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
    for (const a of this.folk) {
      const p = animalPose(a, t);
      const d = Math.hypot(p.x - px, p.z - pz);
      if (d < FOLK_RADIUS) near.push({ a, d });
    }
    near.sort((p, q) => p.d - q.d);
    const chosen = near.slice(0, this.folkCap).map((n) => n.a);
    drawnFolk.list = chosen;
    for (const g of this.groups.values()) {
      if (!g.streamed) continue;
      const next = chosen.filter((a) => g.list.includes(a));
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
    if (this.folk.length && (t - this.picked > RESELECT || t < this.picked)) this.pick(t);
    for (const [sp, { mesh, slots: list }] of this.groups) {
      const size = SIZE[sp] * PLAYER_SCALE;
      const still = mesh.geometry.getAttribute("aStill") as InstancedBufferAttribute | undefined;
      list.forEach((a, i) => {
        const pose = animalPose(a, t);
        const moving = pose.moving !== false;
        if (still && still.getX(i) !== (moving ? 0 : 1)) {
          still.setX(i, moving ? 0 : 1);
          still.needsUpdate = true;
        }
        const step = moving ? t * a.speed * (a.outfit ? 4 : 5) + i : i;
        // A slight sway and a small bob in time with the steps (the legs do the walking, in the shader), not a hop.
        this.q.setFromAxisAngle(UP, pose.heading);
        const person = a.outfit !== undefined;
        // People sway and bob a little; animals waddle and hop more.
        this.qz.setFromAxisAngle(FRONT, Math.sin(step) * (person ? 0.04 : 0.05));
        this.q.multiply(this.qz);
        this.p.set(pose.x, Math.abs(Math.sin(step)) * (person ? 0.02 : 0.025) * size, pose.z);
        this.m.compose(this.p, this.q, this.s.setScalar(size * (0.9 + (a.scale - 1.1) * 0.15)));
        mesh.setMatrixAt(i, this.m);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    for (const { mesh } of this.groups.values()) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.groups.clear();
    this.folk = [];
    drawnFolk.list = [];
    this.material?.dispose();
    this.material = null;
    this.walkerMaterial?.dispose();
    this.walkerMaterial = null;
  }
}
