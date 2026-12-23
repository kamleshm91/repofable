import type { MapPoi } from "../mapPois";
import type { RoadGraph } from "../roadGraph";

/**
 * What the walk scene tells the two maps (D-101): the places it built, the street graph routes are found on, and the house check that keeps
 * a route's first and last steps out of gardens. Module state like `marker`: written when the scene is planned, read by the map canvases.
 */
export const mapInfo = {
  pois: [] as MapPoi[],
  graph: null as RoadGraph | null,
  leg: undefined as ((p: { x: number; z: number }, q: { x: number; z: number }) => boolean) | undefined,
  /** The island's rounded rectangle (centred on the origin), drawn as the land. */
  island: null as { width: number; depth: number; radius: number } | null,
  /** The market square's paving. */
  market: null as { x: number; z: number; r: number; outline?: ReadonlyArray<{ x: number; z: number }> } | null,
  /** The neighbourhood squares' paving (D-111). */
  squares: [] as ReadonlyArray<{ x: number; z: number; r: number; outline?: ReadonlyArray<{ x: number; z: number }> }>,
  /** Bumped on every write so a map knows to redraw its static layer. */
  version: 0,
};

export function setMapInfo(next: Omit<typeof mapInfo, "version">) {
  Object.assign(mapInfo, next);
  mapInfo.version++;
}
