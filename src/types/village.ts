// Output of the street-based site planner (src/lib/village). Plain JSON, deterministic. Mirrors docs/data-model.md section 4b.
import type { BuildingClass } from "@/lib/scale/bible";

export interface Vec2 {
  x: number;
  z: number;
}

export type DistrictCharacter = "shopfront" | "workshop" | "library" | "farm" | "market" | "residential";

export interface VillageStreet {
  id: string;
  kind: "main" | "lane" | "path" | "bridge" | "ford";
  points: Vec2[];
  /** Carriageway width in meters. */
  width: number;
  /** Paved strip on each side, meters. */
  sidewalk: number;
  /** The folder (or virtual row of a folder) this street serves. */
  folderId?: string;
  name: string;
}

export interface VillageBuilding {
  fileId: string;
  folderId: string;
  /** Top-level neighbourhood id, or "(root)". */
  district: string;
  cls: BuildingClass;
  /** Center of the footprint, meters. */
  x: number;
  z: number;
  /** Ground height at the center (a flat pad is cut here). */
  y: number;
  /** Footprint width (along the street) and length (depth). */
  w: number;
  l: number;
  height: number;
  storeys: number;
  /** three.js rotation about Y: the door is on the local +z face. */
  rotationY: number;
  door: Vec2;
  seed: number;
}

export interface VillagePlot {
  fileId: string;
  streetId: string;
  x: number;
  z: number;
  w: number;
  l: number;
  rotationY: number;
}

export interface VillageDistrict {
  id: string;
  folderId: string;
  path: string;
  name: string;
  level: number;
  character: DistrictCharacter;
  /** Oriented rectangle that holds the whole neighbourhood. */
  rect: { x: number; z: number; w: number; l: number; rotationY: number };
}

export type VillagePropKind = "lamp" | "signpost" | "gate_post" | "fountain" | "well";
export interface VillageProp {
  id: string;
  kind: VillagePropKind;
  x: number;
  z: number;
  rotationY: number;
  /** Footprint radius for collision. */
  r: number;
  streetId?: string;
  text?: string;
  districtId?: string;
}

export interface VillageBuffer {
  districtId: string;
  kind: "hedge" | "wall";
  points: Vec2[];
  width: number;
}

export interface Heightfield {
  minX: number;
  minZ: number;
  cell: number;
  nx: number;
  nz: number;
  /** Row-major (z rows), meters, rounded to centimeters. */
  heights: number[];
}

export interface VillagePlan {
  schemaVersion: 1;
  repoId: string;
  seed: number;
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
  plaza: { x: number; z: number; radius: number };
  streets: VillageStreet[];
  plots: VillagePlot[];
  buildings: VillageBuilding[];
  districts: VillageDistrict[];
  props: VillageProp[];
  buffers: VillageBuffer[];
  /** Round paving patches where streets meet (corner radii are cut by these). */
  junctions: Array<{ x: number; z: number; r: number }>;
  river: { center: Vec2[]; halfWidth: number; band: number; level: number };
  forest: { minX: number; minZ: number; maxX: number; maxZ: number };
  terrain: Heightfield;
  /** Things the planner could not place and removed (should be empty). */
  dropped: string[];
}
