/*
 * The scale bible (docs/scale.md). 1 world unit = 1 meter. Every size in the village planner and every model range check
 * reads from here, so there is one place to change a number.
 */

export const HUMAN = { height: 1.7, door: { height: 2.1, width: 1.0 }, storey: 2.8, windowSill: 0.9 } as const;

export const STREET = {
  main: { carriageway: 6, sidewalk: 1.5 },
  lane: { carriageway: 4, sidewalk: 0 },
  path: { carriageway: 1.5, sidewalk: 0 },
  bridge: { carriageway: 4, sidewalk: 0 },
} as const;
export type StreetKind = keyof typeof STREET;

export const LAMP = { height: 3.5, spacing: [12, 15] as const, maxGap: 18, offsetFromEdge: 0.5 } as const;

/** Size ranges in meters: footprint width (along the street) and length (depth), and total height. */
export interface Range {
  min: number;
  max: number;
}
export interface BuildingClassSpec {
  width: Range;
  length: Range;
  storeys: Range;
  /** Eave-to-ground wall height range; the roof adds on top, up to `height.max`. */
  height: Range;
}
export const BUILDING_CLASSES = {
  hut: { width: { min: 3.5, max: 4.5 }, length: { min: 4.5, max: 5.5 }, storeys: { min: 1, max: 1 }, height: { min: 3, max: 5 } },
  cottage: { width: { min: 4.5, max: 6 }, length: { min: 6, max: 8 }, storeys: { min: 1, max: 2 }, height: { min: 4, max: 8 } },
  townhouse: { width: { min: 5.5, max: 7 }, length: { min: 8, max: 10 }, storeys: { min: 2, max: 3 }, height: { min: 7, max: 11.5 } },
  hall: { width: { min: 9, max: 11 }, length: { min: 14, max: 17 }, storeys: { min: 2, max: 3 }, height: { min: 8, max: 13 } },
  manor: { width: { min: 11, max: 14 }, length: { min: 16, max: 20 }, storeys: { min: 3, max: 4 }, height: { min: 11, max: 16 } },
  barn: { width: { min: 11, max: 13 }, length: { min: 18, max: 22 }, storeys: { min: 1, max: 2 }, height: { min: 7, max: 11 } },
  tower: { width: { min: 6, max: 8 }, length: { min: 6, max: 8 }, storeys: { min: 4, max: 7 }, height: { min: 14, max: 22 } },
  /** The entry-point file: about 10 m across and 30 m tall. */
  town_hall: { width: { min: 9, max: 11 }, length: { min: 9, max: 11 }, storeys: { min: 8, max: 11 }, height: { min: 27, max: 33 } },
} as const satisfies Record<string, BuildingClassSpec>;
export type BuildingClass = keyof typeof BUILDING_CLASSES;
export const BUILDING_CLASS_NAMES = Object.keys(BUILDING_CLASSES) as BuildingClass[];

/** Props and creatures: [min, max] of the longest horizontal dimension, and of the height, in meters. */
export interface ModelSpec {
  longest: Range;
  height: Range;
}
export const MODEL_RANGES = {
  character: { longest: { min: 0.3, max: 1.2 }, height: { min: 1.4, max: 2.0 } },
  cart: { longest: { min: 2.4, max: 3.6 }, height: { min: 1, max: 2.6 } },
  horse: { longest: { min: 2, max: 2.8 }, height: { min: 1.4, max: 2.2 } },
  sheep: { longest: { min: 0.6, max: 1.0 }, height: { min: 0.5, max: 1.0 } },
  dog: { longest: { min: 0.5, max: 1.1 }, height: { min: 0.4, max: 0.9 } },
  cat: { longest: { min: 0.3, max: 0.6 }, height: { min: 0.2, max: 0.4 } },
  chicken: { longest: { min: 0.3, max: 0.6 }, height: { min: 0.3, max: 0.6 } },
  lamp: { longest: { min: 0.2, max: 0.8 }, height: { min: 3.2, max: 3.8 } },
  tree: { longest: { min: 2.5, max: 12 }, height: { min: 6, max: 14 } },
  bench: { longest: { min: 1.2, max: 2.2 }, height: { min: 0.7, max: 1.2 } },
  stall: { longest: { min: 2, max: 4 }, height: { min: 2, max: 3.2 } },
  well: { longest: { min: 1.2, max: 2.6 }, height: { min: 1.2, max: 4 } },
  fountain: { longest: { min: 3, max: 8 }, height: { min: 1.5, max: 5 } },
  signpost: { longest: { min: 0.4, max: 1.6 }, height: { min: 1.6, max: 3 } },
} as const satisfies Record<string, ModelSpec>;
export type ModelKind = keyof typeof MODEL_RANGES;

/** Footprint and clearance rules used by the planner. */
export const PLOT = {
  sideYard: 2, // clear ground left and right of a house
  setback: 3, // house front to the street edge (sidewalk included in the street)
  backYard: 4.5, // house back to the plot's rear edge
  fenceInset: 0.4,
  /** Buffer between neighbourhoods, meters. */
  bufferMin: 6,
  bufferMax: 10,
  riverWidth: 9,
  riverBand: 26, // river plus banks, where nothing is built
} as const;

export const GRID_CELL = 0.5;

export const inRange = (v: number, r: Range, eps = 1e-6): boolean => v >= r.min - eps && v <= r.max + eps;
