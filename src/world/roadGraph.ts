import { joinedStreets } from "@/lib/vehicles/join";
import { streetIndex } from "@/lib/vehicles/streetIndex";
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
  // Landing points per street: segment index (ending at that vertex) and how far along it.
  const landings: Array<Array<{ at: number; t: number; q: Point }>> = [];
  // Only the streets near an end can take it (a grid of their segments).
  const near = streetIndex(usable);
  const widest = Math.max(0, ...usable.map((r) => r.width));
  usable.forEach((road, ri) => {
    for (const end of [road.points[0], road.points[road.points.length - 1]]) {
      const hits: Array<{ d: number; q: Point; rj: number; at: number; t: number }> = [];
      near.indices(end.x, end.z, Math.max(widest / 2 + 1.5, (widest + road.width) / 2 + 0.5)).forEach((rj) => {
        const other = usable[rj];
        if (rj === ri) return;
        for (let i = 1; i < other.points.length; i++) {
          const a = other.points[i - 1];
          const b = other.points[i];
          const ex = b.x - a.x;
          const ez = b.z - a.z;
          const t = Math.min(1, Math.max(0, ((end.x - a.x) * ex + (end.z - a.z) * ez) / (ex * ex + ez * ez || 1)));
          const q = { x: a.x + ex * t, z: a.z + ez * t };
          const d = Math.hypot(end.x - q.x, end.z - q.z);
          // An end joins a street its paving reaches: within the other's half-width and a step, or where the two pavements overlap.
          if (d < Math.max(other.width / 2 + 1.5, (other.width + road.width) / 2 + 0.5)) hits.push({ d, q, rj, at: i, t });
        }
      });
      // Another street ending at the same spot is the same node already, not a junction: the end looks past it for a street to join.
      const shared = (h: (typeof hits)[number]) => {
        const P = usable[h.rj].points;
        return h.d < 0.5 && [P[0], P[P.length - 1]].some((p) => Math.hypot(p.x - h.q.x, p.z - h.q.z) < 0.5);
      };
      const found = hits.filter((h) => !shared(h)).sort((x, y) => x.d - y.d)[0];
      if (found) {
        if (found.d > 0.05) links.push([end, found.q, ri]);
        // The landing point goes into the other street (below), unless it is already one of its vertices.
        if (!usable[found.rj].points.some((p) => Math.hypot(p.x - found.q.x, p.z - found.q.z) < 0.5)) (landings[found.rj] ??= []).push({ at: found.at, t: found.t, q: found.q });
      }
    }
  });

  // Streets that cross part-way (neither ends there) meet at the crossing, and a street laid over another along a shared folder edge meets
  // it at each of its corners: both take the point, so the walk can turn there.
  const land = (rj: number, at: number, t: number, q: Point) => {
    if (t <= 1e-4 || t >= 1 - 1e-4) return;
    (landings[rj] ??= []).push({ at, t, q });
  };
  usable.forEach((road, ri) => {
    const P = road.points;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1];
      const b = P[i];
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const len = Math.hypot(ex, ez);
      if (len < 1e-6) continue;
      near.indices((a.x + b.x) / 2, (a.z + b.z) / 2, len / 2 + 1).forEach((rj) => {
        if (rj <= ri) return;
        const Q = usable[rj].points;
        for (let j = 1; j < Q.length; j++) {
          const c = Q[j - 1];
          const d = Q[j];
          const fx = d.x - c.x;
          const fz = d.z - c.z;
          const den = ex * fz - ez * fx;
          if (Math.abs(den) > 1e-9 * len * Math.hypot(fx, fz)) {
            const t = ((c.x - a.x) * fz - (c.z - a.z) * fx) / den;
            const u = ((c.x - a.x) * ez - (c.z - a.z) * ex) / den;
            if (t > 0 && t < 1 && u > 0 && u < 1) {
              const q = { x: a.x + ex * t, z: a.z + ez * t };
              land(ri, i, t, q);
              land(rj, j, u, q);
            }
            continue;
          }
          // Parallel: on the same line, each takes the other's corners that lie inside it.
          const flen2 = fx * fx + fz * fz || 1;
          const off = Math.abs((c.x - a.x) * ez - (c.z - a.z) * ex) / len;
          if (off > 0.6) continue;
          for (const v of [c, d]) land(ri, i, ((v.x - a.x) * ex + (v.z - a.z) * ez) / (len * len), { x: v.x, z: v.z });
          for (const v of [a, b]) land(rj, j, ((v.x - c.x) * fx + (v.z - c.z) * fz) / flen2, { x: v.x, z: v.z });
        }
      });
    }
  });
  // Each street takes its landing points in order along it: several side streets meeting one long stretch must split it in the order they
  // meet it, or the street would run back and forth between them.
  landings.forEach((list, ri) => {
    if (!list) return;
    const src = usable[ri].points;
    const out: Point[] = [{ ...src[0] }];
    for (let i = 1; i < src.length; i++) {
      const here = list.filter((l) => l.at === i).sort((a, b) => a.t - b.t);
      let lastT = -1;
      for (const l of here) {
        if (l.t - lastT < 1e-6) continue;
        lastT = l.t;
        if (Math.hypot(l.q.x - out[out.length - 1].x, l.q.z - out[out.length - 1].z) >= 0.5) out.push({ ...l.q });
      }
      out.push({ ...src[i] });
    }
    polylines[ri] = out;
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

const EDGE_CELL = 40;
const edgeGrids = new WeakMap<RoadGraph, Map<number, number[]>>();
const cellKey = (i: number, j: number) => i * 73856093 + j * 19349663;

/** The graph's edges bucketed by the grid cells their extent covers, built once per graph (a big town has tens of thousands). */
function edgeGrid(graph: RoadGraph): Map<number, number[]> {
  let grid = edgeGrids.get(graph);
  if (grid) return grid;
  grid = new Map();
  graph.edges.forEach((e, i) => {
    const a = graph.nodes[e.a];
    const b = graph.nodes[e.b];
    for (let x = Math.floor(Math.min(a.x, b.x) / EDGE_CELL); x <= Math.floor(Math.max(a.x, b.x) / EDGE_CELL); x++)
      for (let z = Math.floor(Math.min(a.z, b.z) / EDGE_CELL); z <= Math.floor(Math.max(a.z, b.z) / EDGE_CELL); z++) {
        const k = cellKey(x, z);
        (grid!.get(k) ?? grid!.set(k, []).get(k)!).push(i);
      }
  });
  edgeGrids.set(graph, grid);
  return grid;
}

type Hit = { edge: number; t: number; q: Point; d: number };

function project(graph: RoadGraph, i: number, p: Point): Hit {
  const e = graph.edges[i];
  const a = graph.nodes[e.a];
  const b = graph.nodes[e.b];
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * ex + (p.z - a.z) * ez) / (ex * ex + ez * ez || 1)));
  const q = { x: a.x + ex * t, z: a.z + ez * t };
  return { edge: i, t, q, d: Math.hypot(p.x - q.x, p.z - q.z) };
}

/** Edges with a cell within `rings` cells of p's cell, each once, in index order. */
function edgesNear(graph: RoadGraph, p: Point, rings: number): number[] {
  const grid = edgeGrid(graph);
  const ci = Math.floor(p.x / EDGE_CELL);
  const cj = Math.floor(p.z / EDGE_CELL);
  const seen = new Set<number>();
  for (let i = ci - rings; i <= ci + rings; i++) for (let j = cj - rings; j <= cj + rings; j++) for (const e of grid.get(cellKey(i, j)) ?? []) seen.add(e);
  return [...seen].sort((x, y) => x - y);
}

/**
 * The point of the graph's streets nearest p: which edge, how far along it (0 at node a, 1 at node b), and the point itself. With
 * `reachable`, the nearest of those within `reach` that it accepts (a house's back street is near but behind the house), or null.
 */
export function nearestOnGraph(graph: RoadGraph, p: Point, reachable?: (q: Point) => boolean, reach = 40): Hit | null {
  if (graph.edges.length === 0) return null;
  if (reachable) {
    const all = edgesNear(graph, p, Math.ceil(reach / EDGE_CELL)).map((i) => project(graph, i, p)).filter((h) => h.d <= reach);
    all.sort((x, y) => x.d - y.d || x.edge - y.edge);
    for (const c of all.slice(0, 24)) if (reachable(c.q)) return c;
    return null;
  }
  // Search outward ring by ring; once something is found, one more ring settles it (an edge in a further cell is further away).
  for (let rings = 1; ; rings *= 2) {
    let best: Hit | null = null;
    for (const i of edgesNear(graph, p, rings)) {
      const h = project(graph, i, p);
      if (!best || h.d < best.d - 1e-9) best = h;
    }
    if (best && best.d <= rings * EDGE_CELL) return best;
    if (rings > 1 << 12) return best;
  }
}

/**
 * The shortest way along the streets from the street point nearest `from` to the one nearest `to` (Dijkstra over the graph, entering and
 * leaving part-way along an edge; `leg`, when given, says whether the straight walk between a door and a street point is clear). Returns the centreline points with the footpath lane of each stretch (`lanes[i]` is the lane of the
 * stretch ending at point i), or null when the two are not connected.
 */
export function shortestRoute(graph: RoadGraph, from: Point, to: Point, leg?: (p: Point, q: Point) => boolean, maxLength = Infinity): { points: Point[]; lanes: number[]; length: number } | null {
  const A = nearestOnGraph(graph, from, leg && ((q) => leg(from, q)));
  const B = nearestOnGraph(graph, to, leg && ((q) => leg(to, q)));
  if (!A || !B) return null;
  const ea = graph.edges[A.edge];
  const eb = graph.edges[B.edge];
  if (A.edge === B.edge) return { points: [A.q, B.q], lanes: [ea.lane, ea.lane], length: Math.abs(A.t - B.t) * ea.length };
  const n = graph.nodes.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const via = new Int32Array(n).fill(-1);
  const heap: Array<[number, number]> = [];
  const push = (d: number, v: number) => {
    heap.push([d, v]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const seed = (v: number, d: number) => {
    if (d < dist[v]) {
      dist[v] = d;
      via[v] = A.edge;
      push(d, v);
    }
  };
  seed(ea.a, A.t * ea.length);
  seed(ea.b, (1 - A.t) * ea.length);
  // Stop once both ends of the last edge are settled, or when every way left is longer than `maxLength`.
  let settled = 0;
  while (heap.length) {
    const [d, v] = pop();
    if (d > dist[v]) continue;
    if (d > maxLength) break;
    if (v === eb.a || v === eb.b) {
      settled++;
      if (settled === (eb.a === eb.b ? 1 : 2)) break;
    }
    for (const ei of graph.adj[v]) {
      const e = graph.edges[ei];
      const w = e.a === v ? e.b : e.a;
      const nd = d + e.length;
      if (nd < dist[w] - 1e-9) {
        dist[w] = nd;
        prev[w] = v;
        via[w] = ei;
        push(nd, w);
      }
    }
  }
  const endA = dist[eb.a] + B.t * eb.length;
  const endB = dist[eb.b] + (1 - B.t) * eb.length;
  const last = endA <= endB ? eb.a : eb.b;
  const length = Math.min(endA, endB);
  if (!Number.isFinite(length)) return null;
  const chain: number[] = [];
  for (let v = last; v !== -1; v = prev[v]) chain.push(v);
  chain.reverse();
  const points: Point[] = [A.q];
  const lanes: number[] = [ea.lane];
  for (const v of chain) {
    points.push(graph.nodes[v]);
    lanes.push(graph.edges[via[v]].lane);
  }
  points.push(B.q);
  lanes.push(eb.lane);
  return { points, lanes, length };
}
