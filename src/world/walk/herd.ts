import { Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshToonMaterial, Quaternion, Vector3 } from "three";
import { propPath } from "../assets";
import { animalPose, type Animal } from "../life";
import { commit, createBatch, createTintMaterial, gaitPhase, resolvedGeo, writeInstance } from "./glbKit";
import { PLAYER_SCALE } from "./state";

export const SPECIES = ["sheep", "cow", "dog", "cat", "chicken", "villager-a", "villager-b", "villager-c", "villager-d"] as const;
type Species = (typeof SPECIES)[number];
/** Species that borrow another species' model (cattle are the sheep model, bigger, in cow coats). */
const MODEL: Partial<Record<Species, string>> = { cow: "sheep" };
const UP = new Vector3(0, 1, 0);
const FRONT = new Vector3(0, 0, 1);
/** Species size relative to the courier model's scale. */
const SIZE: Record<Species, number> = { sheep: 1.15, cow: 1.5, dog: 1.0, cat: 1.0, chicken: 1.0, "villager-a": 1.0, "villager-b": 1.0, "villager-c": 1.0, "villager-d": 1.0 };

/** The walk scene's creatures: one InstancedMesh per species, repositioned each frame from `animalPose` (a pure function of time). Plain class so the frame loop stays out of React. */
export class Herd {
  private groups = new Map<Species, { mesh: InstancedMesh; list: Animal[] }>();
  private material: MeshToonMaterial | null = null;
  private walkerMaterial: MeshToonMaterial | null = null;
  private m = new Matrix4();
  private q = new Quaternion();
  private qz = new Quaternion();
  private p = new Vector3();
  private s = new Vector3();

  build(parent: Group, animals: readonly Animal[]) {
    this.dispose();
    this.material = createTintMaterial(false, false, "quad");
    // Townspeople get a leg and arm swing in the vertex shader, animals a trot.
    this.walkerMaterial = createTintMaterial(false, false, true);
    for (const sp of SPECIES) {
      const list = animals.filter((a) => a.species === sp);
      const geo = resolvedGeo.get(propPath(MODEL[sp] ?? sp));
      if (!geo || list.length === 0) continue;
      const mesh = createBatch(geo, sp.startsWith("villager") ? this.walkerMaterial : this.material, list.length);
      // Townspeople: who is standing still this frame (waiting at a crossing), read by the walking shader.
      if (sp.startsWith("villager")) mesh.geometry.setAttribute("aStill", new InstancedBufferAttribute(new Float32Array(list.length), 1));
      mesh.castShadow = true;
      mesh.raycast = () => null;
      // Species coats are the instance's wall tint; everything else on the model is fixed color.
      list.forEach((a, i) => writeInstance(mesh, i, this.m.identity(), a.outfit?.[0] ?? a.color, a.outfit?.[1] ?? a.color, a.outfit?.[2] ?? a.color));
      commit(mesh, list.length);
      parent.add(mesh);
      this.groups.set(sp, { mesh, list });
    }
  }

  frame(t: number) {
    gaitPhase.value = t * 6;
    for (const [sp, { mesh, list }] of this.groups) {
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
    this.material?.dispose();
    this.material = null;
    this.walkerMaterial?.dispose();
    this.walkerMaterial = null;
  }
}
