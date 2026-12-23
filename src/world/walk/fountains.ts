/*
 * Running water for every fountain (D-112): where each fountain's spout, upper bowl and basin are, so the water layer can play a jet
 * from the spout, water spilling over the upper bowl into the basin, and ripples on the basin. Two kinds of fountain stand in the town:
 * the kit's fountain (the square's, the decor's), whose proportions come from its model, and a docs or examples folder's monument at a
 * crossroads (streetModels), built in world units. Pure, so the layer and the tests read the same places.
 */
import type { Monument } from "../monumentPlan";
import type { PropItem } from "./propPlan";

export interface FountainSpot {
  x: number;
  z: number;
  /** Where the jet leaves the spout, and how high it rises above that. */
  spoutY: number;
  jet: number;
  /** The upper bowl's water: its height and radius (the jet falls into it, and it spills over its rim). */
  bowlY: number;
  bowlR: number;
  /** The basin's water: its height and radius (the spill lands in it, and the ripples spread on it). */
  basinY: number;
  basinR: number;
}

/** The kit fountain's parts, in model units (blender/scripts/nature.py `fountain`); the PropLayer draws the model at `scale`. */
const KIT_SPOUT = 1.55;
const KIT_BOWL = { y: 1.05, r: 0.4 };
const KIT_BASIN = { y: 0.37, r: 0.88 };
/** The crossroads fountain's parts, in world units (streetModels `monumentGeometry`). */
export const MONUMENT_FOUNTAIN = { spoutY: 3.7, bowlY: 2.8, bowlR: 0.75, basinY: 1.1, basinR: 1.55 } as const;

/** Every fountain among the props and the crossroads monuments. */
export function planFountains(props: readonly PropItem[], monuments: readonly Pick<Monument, "kind" | "x" | "z">[]): FountainSpot[] {
  const out: FountainSpot[] = [];
  for (const p of props) {
    if (p.asset !== "fountain") continue;
    const s = p.scale;
    out.push({ x: p.x, z: p.z, spoutY: KIT_SPOUT * s, jet: 0.45 * s, bowlY: KIT_BOWL.y * s, bowlR: KIT_BOWL.r * s, basinY: KIT_BASIN.y * s, basinR: KIT_BASIN.r * s });
  }
  for (const m of monuments) {
    if (m.kind !== "fountain") continue;
    const f = MONUMENT_FOUNTAIN;
    out.push({ x: m.x, z: m.z, spoutY: f.spoutY, jet: 0.6, bowlY: f.bowlY, bowlR: f.bowlR, basinY: f.basinY, basinR: f.basinR });
  }
  return out;
}
