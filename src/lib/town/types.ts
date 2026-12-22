import type { Obb, Pt } from "../audit/geometry";

/*
 * Types of the coastal-hillside town plan (D-051, D-052). World frame: x east, z SOUTH (the sea is at +z), y up.
 * A building's door faces (sin rotationY, cos rotationY), the same convention as the audit.
 */

export type RoadClass = "boulevard" | "ring" | "arterial" | "lane" | "promenade" | "path";
export type Side = "N" | "S" | "E" | "W";

export interface RoadNode {
  id: string;
  x: number;
  z: number;
}
/** One straight stretch between two junctions. The graph is planar: edges only meet at nodes. */
export interface RoadEdge {
  id: string;
  cls: RoadClass;
  a: string;
  b: string;
  pa: Pt;
  pb: Pt;
  /** Carriageway width and the paved sidewalk (or verge) on each side. */
  width: number;
  sidewalk: number;
  /** Steeper than a road may be: drawn as stairs. */
  stairs: boolean;
  /** Mean slope along the edge (rise over run, absolute). */
  slope: number;
}

export interface TownBlock {
  id: string;
  col: number;
  row: number;
  /** Land between the road corridors. */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Plaza blocks hold no plots. */
  kind: "plots" | "plaza";
  /** Districts (top-level folders) that own plots here, in order. */
  districts: string[];
}

export interface TownBuilding extends Obb {
  id: string;
  fileId: string;
  folderId: string;
  district: string;
  blockId: string;
  side: Side | "plaza";
  cls: string;
  height: number;
  storeys: number;
  seed: number;
  /** In front of the wall, where the door path starts. */
  door: Pt;
  /** The clear rectangle in front of the door: 2.5 m wide, 3 m deep. */
  apron: Obb;
}

/** One lot: the house, 2 m of side yard on each side, the street frontage, the back yard. Plots of one town never overlap. */
export interface TownPlot extends Obb {
  id: string;
  buildingId: string;
  blockId: string;
}

export type GardenKind = "flowerbed" | "pot" | "bush" | "tree" | "veg-patch" | "woodpile" | "laundry-line" | "doormat";
export type GardenZone = "front" | "side" | "back" | "door";
/** A garden piece; footprint is a rotated rectangle in world space (rotation follows its house). Everything is a socket-free ground prop. */
export interface GardenItem extends Obb {
  id: string;
  kind: GardenKind;
  zone: GardenZone;
  buildingId: string;
  plotId: string;
}

export type FenceStyle = "picket" | "hedge" | "stone-wall";
/** The boundary of one plot as one chain: it starts at the left gate post, runs round the plot, ends at the right gate post. The gate sits between the posts, on the door path. */
export interface Fence {
  id: string;
  plotId: string;
  style: FenceStyle;
  thickness: number;
  pts: Pt[];
  gate: { x: number; z: number; width: number; rotationY: number };
}

export interface TownProp {
  id: string;
  kind: "lamp" | "signpost" | "gate-arch" | "hedge";
  x: number;
  z: number;
  r: number;
  districtId?: string;
  /** Only hedge: the length along `rotationY`. */
  length?: number;
  rotationY?: number;
}

export interface TownDistrict {
  id: string;
  name: string;
  path: string;
  files: number;
  blocks: string[];
}

export interface Coast {
  /** z of the waterline at a given x. */
  shoreZ: (x: number) => number;
  promenadeZ: number;
  /** Pier into the water, harbor for the dependency boats. */
  pier: { x: number; z0: number; z1: number };
  lighthouse: Pt;
  /** Beach strip between the promenade and the waterline at the boulevard. */
  beachDepth: number;
}

export interface TownPlan {
  repoId: string;
  seed: number;
  cols: number;
  rows: number;
  /** Row of blocks that holds the market square; the rows above it are the hill. */
  plazaRow: number;
  nodes: RoadNode[];
  edges: RoadEdge[];
  /** Door paths: kept apart from the street graph, each ends on a street. */
  doorPaths: Array<{ id: string; buildingId: string; from: Pt; to: Pt; width: number }>;
  blocks: TownBlock[];
  plaza: { x0: number; z0: number; x1: number; z1: number; cx: number; cz: number };
  buildings: TownBuilding[];
  plots: TownPlot[];
  gardens: GardenItem[];
  fences: Fence[];
  props: TownProp[];
  districts: TownDistrict[];
  coast: Coast;
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
  dropped: string[];
  heightAt: (x: number, z: number) => number;
}
