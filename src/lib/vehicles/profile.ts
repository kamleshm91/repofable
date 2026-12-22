/**
 * How a street is laid out across its width: a footpath on each side and a carriageway between. The renderer, the vehicle
 * simulation and the townspeople all read this one function, so what is drawn is what is driven and walked on.
 *
 *   width 14 (main street)  two lanes, every vehicle fits
 *   width 10                two lanes, small vehicles only
 *   width 8 and 6.5         one lane, one vehicle at a time (they meet and pass at the junctions)
 */
export interface RoadProfile {
  /** Footpath width on each side. */
  walk: number;
  /** Paved carriageway width between the footpaths. */
  carriage: number;
  lanes: 1 | 2;
  /** Distance of a lane's centre line from the road centre (0 for a single lane). */
  laneOffset: number;
  /** Clear width of one lane: the widest vehicle (2 x half width) must fit inside it. */
  laneWidth: number;
}

export function roadProfile(width: number): RoadProfile {
  const walk = width >= 14 ? 2.25 : width >= 10 ? 2 : width >= 8 ? 1.8 : 1.5;
  const carriage = width - 2 * walk;
  const lanes: 1 | 2 = width >= 10 ? 2 : 1;
  return { walk, carriage, lanes, laneOffset: lanes === 2 ? carriage / 4 : 0, laneWidth: lanes === 2 ? carriage / 2 : carriage };
}

/** Where a pedestrian walks: the middle of a footpath, on either side. */
export const footpathOffset = (width: number): number => {
  const p = roadProfile(width);
  return p.carriage / 2 + p.walk / 2;
};
