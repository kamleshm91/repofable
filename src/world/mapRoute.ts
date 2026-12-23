import { shortestRoute, type RoadGraph } from "./roadGraph";

/*
 * The way to the map marker along the streets (D-101), as a game map draws it: from where the courier stands, onto the nearest street,
 * along the streets by the shortest way, and off the street to the marker. Re-planned as the courier moves, so taking another turning
 * simply gives a new way.
 */

type Point = { x: number; z: number };

export interface MapRoute {
  points: Point[];
  /** Metres along the way. */
  length: number;
  /** False when no street connects the two: the route is then a straight line. */
  byRoad: boolean;
}

const polyLength = (pts: readonly Point[]) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0), 0);

/** Drops points closer than `min` to the one before (the street points the courier is already on, a doubled node), keeping both ends. */
function tidy(pts: readonly Point[], min = 0.5): Point[] {
  const out: Point[] = [];
  for (const p of pts) if (!out.length || Math.hypot(p.x - out[out.length - 1].x, p.z - out[out.length - 1].z) >= min) out.push(p);
  const last = pts[pts.length - 1];
  if (out.length && out[out.length - 1] !== last) out[out.length - 1] = last;
  return out;
}

/** `leg`, when given, says whether the straight walk between an end and a street point is clear of houses; where no clear leg is found the nearest street point is used anyway. */
export function planRoute(graph: RoadGraph | null, from: Point, to: Point, leg?: (p: Point, q: Point) => boolean): MapRoute {
  const direct = Math.hypot(to.x - from.x, to.z - from.z);
  const road = graph && graph.edges.length > 0 ? (leg && shortestRoute(graph, from, to, leg)) || shortestRoute(graph, from, to) : null;
  if (!road) return { points: [from, to], length: direct, byRoad: false };
  const points = tidy([from, ...road.points, to]);
  return { points, length: polyLength(points), byRoad: true };
}

/** Distance from p to the polyline. */
export function offRoute(points: readonly Point[], p: Point): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, Math.hypot(p.x - (a.x + ex * t), p.z - (a.z + ez * t)));
  }
  return best;
}

/** Within this many metres of the marker the courier has arrived and the marker goes. */
export const ARRIVE = 6;
/** Re-plan after moving this far since the last plan. */
const REPLAN_MOVE = 3;

/** The live route: module state, read by both maps. */
export const route: MapRoute & { target: Point | null; at: Point | null } = { points: [], length: 0, byRoad: false, target: null, at: null };

/**
 * Keeps `route` in step with the courier and the marker; returns "arrived" when the courier reaches the marker. Planning is skipped while
 * the courier stands still, so it costs nothing between moves.
 */
export function keepRoute(graph: RoadGraph | null, player: Point, target: Point | null, leg?: (p: Point, q: Point) => boolean): "none" | "route" | "arrived" {
  if (!target) {
    route.points = [];
    route.length = 0;
    route.target = null;
    route.at = null;
    return "none";
  }
  if (Math.hypot(target.x - player.x, target.z - player.z) < ARRIVE) {
    route.points = [];
    route.length = 0;
    route.target = null;
    route.at = null;
    return "arrived";
  }
  const sameTarget = route.target && route.target.x === target.x && route.target.z === target.z;
  const moved = !route.at || Math.hypot(player.x - route.at.x, player.z - route.at.z) >= REPLAN_MOVE;
  if (!sameTarget || moved) {
    const r = planRoute(graph, player, target, leg);
    route.points = r.points;
    route.length = r.length;
    route.byRoad = r.byRoad;
    route.target = { ...target };
    route.at = { ...player };
  } else if (route.points.length) {
    // Between plans the line still starts at the courier.
    route.points[0] = { x: player.x, z: player.z };
  }
  return "route";
}
