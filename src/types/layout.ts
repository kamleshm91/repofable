// Mirrors docs/data-model.md section 4.
export interface LayoutModel {
  schemaVersion: 1;
  repoId: string;
  bounds: { width: number; depth: number };
  districts: DistrictLayout[];
  lots: LotLayout[];
  roads: RoadSegment[];
  landmarks: Landmark[];
  decor: DecorPlacement[];
}

export interface DistrictLayout {
  folderId: string;
  path: string;
  level: number;
  x: number;
  z: number;
  width: number;
  length: number;
  tint: number;
  label: string;
}

export type Archetype =
  | "cottage"
  | "townhouse"
  | "tower"
  | "barn"
  | "hall"
  | "workshop"
  | "library"
  | "shop"
  | "cabin";

export type RoofStyle = "gable" | "hip" | "cone" | "flat" | "dome";

export interface BuildingStyle {
  archetype: Archetype;
  roofStyle: RoofStyle;
  wallColor: string;
  roofColor: string;
  accentColor: string;
  floors: number;
  seed: number;
}

export interface LotLayout {
  fileId: string;
  folderId: string;
  x: number;
  z: number;
  width: number;
  length: number;
  height: number;
  rotationY: number;
  style: BuildingStyle;
}

export interface RoadSegment {
  id: string;
  kind: "street" | "path" | "bridge";
  points: Array<{ x: number; z: number }>;
  width: number;
  fromId?: string;
  toId?: string;
}

/**
 * A town may have several squares (D-111): the market square, always first among the landmarks and with no `refId`, then up to three
 * neighbourhood squares, each with the folder it belongs to as `refId`.
 */
export interface Landmark {
  id: string;
  kind: "square" | "town_hall" | "well" | "fountain" | "green";
  x: number;
  z: number;
  /** The square only: its size as a round square (D-098); the paving itself fills `width` by `length` (D-108). */
  radius?: number;
  /** A green (D-102), or the square's whole field inside its streets (D-108): open ground, axis-aligned, clear of every street and house. */
  width?: number;
  length?: number;
  /** The entry point (town hall), the court's folder (green), or a neighbourhood square's folder (D-111). */
  refId?: string;
}

export interface DecorPlacement {
  id: string;
  kind:
    | "tree"
    | "well"
    | "bush"
    | "fence"
    | "lamp"
    | "flowerbed"
    | "animal_spawn";
  x: number;
  z: number;
  scale: number;
  rotationY: number;
  variant: number;
  refId?: string;
}
