import { joinedStreets } from "@/lib/vehicles/join";
import { footpathOffset } from "@/lib/vehicles/profile";
import type { LayoutModel } from "@/types";

/*
 * The town's streets as a graph, so a walker can go round a corner onto another street and across the whole town instead of pacing one
 * folder's street back and forth. Each street is a polyline; where a street ends beside another one (a T), the end is joined to the nearest
 * point of that other street, which is split there. Pure and deterministic.
 */

type Point = { x: number; z: number };
type Road = Pick<LayoutModel["roads"][number], "id" | "kind" | "points" | "width">;

export interface Edge {
  a: number;
  b: number;
  length: number;
  /** Where on the street a pedestrian walks (the middle of the footpath), 0 for a plain path. */
  lane: number;
}

export interface RoadGraph {
  nodes: Point[];
  edges: Edge[];
  /** Edge indices at each node. */
  adj: number[][];
  total: number;
}

const key = (p: Point) => `${Math.round(p.x * 2)},${Math.round(p.z * 2)}`;

export function buildRoadGraph(roads: readonly Road[]): RoadGraph {
  const usable = joinedStreets(roads).filter((r) => r.kind !== "bridge" && r.points.length >= 2);
  // Split each street where another street's end lands on it.
  const polylines = usable.map((r) => r.points.map((p) => ({ ...p })));
  const links: Array<[Point, Point, number]> = [];
  usable.forEach((road, ri) => {
    for (const end of [road.points[0], road.points[road.points.length - 1]]) {
      const hits: Array<{ d: number; q: Point; rj: number; at: number }> = [];
      usable.forEach((other, rj) => {
        if (rj === ri) return;
        for (let i = 1; i < other.points.length; i++) {
          const a = other.points[i - 1];
          const b = other.points[i];
          const ex = b.x - a.x;
          const ez = b.z - a.z;
          const t = Math.min(1, Math.max(0, ((end.x - a.x) * ex + (end.z - a.z) * ez) / (ex * ex + ez * ez || 1)));
          const q = { x: a.x + ex * t, z: a.z + ez * t };
          const d = Math.hypot(end.x - q.x, end.z - q.z);
          if (d < other.width / 2 + 1.5) hits.push({ d, q, rj, at: i });
        }
      });
      const found = hits.sort((x, y) => x.d - y.d)[0];
      if (found) {
        if (found.d > 0.05) links.push([end, found.q, ri]);
        // Insert the landing point into the other street unless it is already one of its vertices.
        const poly = polylines[found.rj];
        if (!poly.some((p) => Math.hypot(p.x - found.q.x, p.z - found.q.z) < 0.5)) {
          const idx = poly.findIndex((p, k) => k > 0 && Math.hypot(p.x - usable[found.rj].points[found.at].x, p.z - usable[found.rj].points[found.at].z) < 1e-6);
          if (idx > 0) poly.splice(idx, 0, { ...found.q });
        }
      }
    }
  });

  const nodes: Point[] = [];
  const ids = new Map<string, number>();
  const node = (p: Point) => {
    const k = key(p);
    let id = ids.get(k);
    if (id === undefined) {
      id = nodes.length;
      nodes.push({ x: p.x, z: p.z });
      ids.set(k, id);
    }
    return id;
  };
  const edges: Edge[] = [];
  const addEdge = (p: Point, q: Point, lane: number) => {
    const a = node(p);
    const b = node(q);
    const length = Math.hypot(p.x - q.x, p.z - q.z);
    if (a === b || length < 0.3) return;
    edges.push({ a, b, length, lane });
  };
  usable.forEach((road, ri) => {
    const lane = road.kind === "path" ? 0 : footpathOffset(road.width);
    const poly = polylines[ri];
    for (let i = 1; i < poly.length; i++) addEdge(poly[i - 1], poly[i], lane);
  });
  for (const [p, q, ri] of links) addEdge(p, q, usable[ri].kind === "path" ? 0 : footpathOffset(usable[ri].width));
  const adj: number[][] = nodes.map(() => []);
  edges.forEach((e, i) => {
    adj[e.a].push(i);
    adj[e.b].push(i);
  });
  return { nodes, edges, adj, total: edges.reduce((s, e) => s + e.length, 0) };
}

/**
 * A walk along the graph: starts on `edge` heading away from node `from`, and at every node takes an exit chosen from `pick` (never straight
 * back where there is another way), until it is `minLength` long. Returns the polyline with the footpath lane at each point.
 */
export function walkGraph(graph: RoadGraph, edge: number, from: number, minLength: number, pick: () => number): { points: Point[]; lanes: number[]; firstLength: number } {
  const points: Point[] = [graph.nodes[from]];
  const lanes: number[] = [graph.edges[edge].lane];
  let at = from;
  let e = edge;
  let length = 0;
  let firstLength = 0;
  for (let step = 0; step < 24; step++) {
    const ed = graph.edges[e];
    const to = ed.a === at ? ed.b : ed.a;
    points.push(graph.nodes[to]);
    lanes.push(ed.lane);
    length += ed.length;
    if (step === 0) firstLength = ed.length;
    if (length >= minLength) break;
    const exits = graph.adj[to].filter((x) => x !== e);
    const options = exits.length ? exits : [e];
    e = options[Math.floor(pick() * options.length)];
    at = to;
  }
  return { points, lanes, firstLength };
}
