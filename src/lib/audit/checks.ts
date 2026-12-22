import { BUILDING_CLASSES, LAMP, PLOT, inRange, type BuildingClass } from "../scale/bible";
import { modelViolations } from "./modelScale";
import { p1Violations } from "./p1checks";
import {
  SpatialHash,
  obbOverlap,
  obbRadius,
  pointObbDistance,
  pointPolyline,
  pointSegment,
  polylineLength,
  segSeg,
  segmentObbDistance,
  type Obb,
  type Pt,
} from "./geometry";
import type { AuditBuilding, AuditReport, AuditRoad, AuditWorld, CheckId, Violation } from "./types";

const CHECKS: CheckId[] = [
  "building-building",
  "building-road",
  "prop-in-building",
  "prop-on-road",
  "in-water",
  "door-unreachable",
  "lamp-gap",
  "model-scale",
  "district-buffer",
  "road-graph",
  "door-apron",
  "plot-fit",
  "roof-overlap",
  "garden",
  "fence",
  "terrain",
];
/** The root district (the plaza ring) has no neighbour buffer to audit. */
export const ROOT_DISTRICT = "(root)";
const DOOR_OFFSET = 1; // the door point sits this far in front of the wall
const REACH = 8; // a door farther than this from any road or path has no way out
const NODE_TOL = 0.35;

export const corridor = (r: AuditRoad): number => r.width / 2 + r.sidewalk;

export function doorPoint(b: Obb): Pt {
  const s = Math.sin(b.rotationY);
  const c = Math.cos(b.rotationY);
  const d = b.l / 2 + DOOR_OFFSET;
  return { x: b.x + s * d, z: b.z + c * d };
}

function riverDistance(center: Pt[], p: Pt): number {
  return pointPolyline(p, center).dist;
}

export function runAudit(world: AuditWorld): AuditReport {
  const violations: Violation[] = [];
  const add = (v: Violation) => violations.push(v);

  // ---- broad phase
  const bHash = new SpatialHash<AuditBuilding>(32);
  for (const b of world.buildings) {
    const r = obbRadius(b);
    bHash.insert(b, b.x - r, b.z - r, b.x + r, b.z + r);
  }
  type Seg = { road: AuditRoad; a: Pt; b: Pt };
  const sHash = new SpatialHash<Seg>(32);
  const allSegs: Seg[] = [];
  for (const road of world.roads) {
    const hw = corridor(road);
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      allSegs.push({ road, a, b });
      sHash.insert({ road, a, b }, Math.min(a.x, b.x) - hw, Math.min(a.z, b.z) - hw, Math.max(a.x, b.x) + hw, Math.max(a.z, b.z) + hw);
    }
  }

  // ---- 1. building-building
  for (const b of world.buildings) {
    const r = obbRadius(b);
    for (const o of bHash.query(b.x - r, b.z - r, b.x + r, b.z + r)) {
      if (o.id <= b.id) continue;
      if (obbOverlap(b, o)) add({ check: "building-building", a: b.id, b: o.id, x: b.x, z: b.z, detail: "footprints overlap" });
    }
  }

  // ---- 2. building-road
  for (const b of world.buildings) {
    const r = obbRadius(b);
    const seen = new Set<AuditRoad>();
    for (const s of sHash.query(b.x - r - 2, b.z - r - 2, b.x + r + 2, b.z + r + 2)) {
      if (seen.has(s.road)) continue;
      if (segmentObbDistance(s.a, s.b, b) < corridor(s.road) - 1e-6) {
        seen.add(s.road);
        add({ check: "building-road", a: b.id, b: s.road.id, x: b.x, z: b.z, detail: `inside the ${s.road.kind} corridor` });
      }
    }
  }

  // ---- 3 and 4. props against buildings and roads
  for (const p of world.props) {
    for (const b of bHash.query(p.x - 20, p.z - 20, p.x + 20, p.z + 20)) {
      if (pointObbDistance(b, p) < p.r - 1e-6 || (p.r === 0 && pointObbDistance(b, p) === 0)) {
        add({ check: "prop-in-building", a: p.id, b: b.id, x: p.x, z: p.z, detail: `${p.kind} inside a footprint` });
        break;
      }
    }
    for (const s of sHash.query(p.x - 8, p.z - 8, p.x + 8, p.z + 8)) {
      if (pointSegment(p, s.a, s.b).dist < s.road.width / 2 + p.r - 1e-6) {
        add({ check: "prop-on-road", a: p.id, b: s.road.id, x: p.x, z: p.z, detail: `${p.kind} on the ${s.road.kind}` });
        break;
      }
    }
  }
  for (const [i, l] of world.lamps.entries()) {
    const id = `lamp#${i}`;
    for (const b of bHash.query(l.x - 20, l.z - 20, l.x + 20, l.z + 20)) {
      if (pointObbDistance(b, l) < 0.15) {
        add({ check: "prop-in-building", a: id, b: b.id, x: l.x, z: l.z, detail: "lamp inside a footprint" });
        break;
      }
    }
    for (const s of sHash.query(l.x - 8, l.z - 8, l.x + 8, l.z + 8)) {
      if (pointSegment(l, s.a, s.b).dist < s.road.width / 2 + 0.15 - 1e-6) {
        add({ check: "prop-on-road", a: id, b: s.road.id, x: l.x, z: l.z, detail: `lamp on the ${s.road.kind}` });
        break;
      }
    }
  }

  // ---- 5. in water (anything but a bridge or ford)
  for (const w of world.water) {
    const inWater = (p: Pt, margin = 0) => riverDistance(w.center, p) < w.halfWidth + margin;
    for (const b of world.buildings) if (inWater(b, obbRadius(b) * 0.5)) add({ check: "in-water", a: b.id, x: b.x, z: b.z, detail: "building in the river" });
    for (const p of world.props) if (inWater(p, p.r)) add({ check: "in-water", a: p.id, x: p.x, z: p.z, detail: `${p.kind} in the river` });
    world.lamps.forEach((l, i) => {
      if (inWater(l)) add({ check: "in-water", a: `lamp#${i}`, x: l.x, z: l.z, detail: "lamp in the river" });
    });
    for (const road of world.roads) {
      if (road.kind === "bridge" || road.kind === "ford") continue;
      for (let i = 1; i < road.points.length; i++) {
        const a = road.points[i - 1];
        const b = road.points[i];
        const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
        let bad = false;
        for (let k = 0; k <= n && !bad; k++) {
          const p = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
          if (inWater(p, -0.5)) {
            add({ check: "in-water", a: road.id, x: p.x, z: p.z, detail: `${road.kind} runs through the river without a bridge` });
            bad = true;
          }
        }
        if (bad) break;
      }
    }
  }

  // ---- 6. doors reach the plaza through the road graph
  const parent = world.roads.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const index = new Map<AuditRoad, number>(world.roads.map((r, i) => [r, i]));
  for (const road of world.roads) {
    for (const end of [road.points[0], road.points[road.points.length - 1]]) {
      for (const s of sHash.query(end.x - 2, end.z - 2, end.x + 2, end.z + 2)) {
        if (s.road === road) continue;
        // a road that ends inside another street's paved corridor is joined to it (door paths end at the carriageway edge)
        if (pointSegment(end, s.a, s.b).dist <= corridor(s.road) + NODE_TOL) {
          parent[find(index.get(road) as number)] = find(index.get(s.road) as number);
        }
      }
    }
  }
  // streets that cross are joined too (a lane running through a trunk street)
  for (const s of allSegs) {
    for (const o of sHash.query(Math.min(s.a.x, s.b.x) - 1, Math.min(s.a.z, s.b.z) - 1, Math.max(s.a.x, s.b.x) + 1, Math.max(s.a.z, s.b.z) + 1)) {
      if (o.road !== s.road && segSeg(s.a, s.b, o.a, o.b)) parent[find(index.get(s.road) as number)] = find(index.get(o.road) as number);
    }
  }
  let plazaComponent = -1;
  if (world.plaza) {
    let best = Infinity;
    for (const road of world.roads) {
      const d = pointPolyline(world.plaza, road.points).dist;
      if (d < best) {
        best = d;
        plazaComponent = find(index.get(road) as number);
      }
    }
  }
  for (const b of world.buildings) {
    const dp = doorPoint(b);
    let near: AuditRoad | null = null;
    let best = Infinity;
    for (const s of sHash.query(dp.x - REACH, dp.z - REACH, dp.x + REACH, dp.z + REACH)) {
      const d = pointSegment(dp, s.a, s.b).dist - corridor(s.road);
      if (d < best) {
        best = d;
        near = s.road;
      }
    }
    if (!near || best > REACH) add({ check: "door-unreachable", a: b.id, x: dp.x, z: dp.z, detail: "no road or path within reach of the door" });
    else if (world.plaza && find(index.get(near) as number) !== plazaComponent)
      add({ check: "door-unreachable", a: b.id, b: near.id, x: dp.x, z: dp.z, detail: "its street is cut off from the plaza" });
  }

  // ---- 7. lamp gaps on every street
  let maxLampGap = 0;
  let roadMeters = 0;
  const lampStreet: Record<string, boolean> = { main: true, lane: true, bridge: true, ford: true, path: false };
  for (const road of world.roads) {
    roadMeters += polylineLength(road.points);
    if (!lampStreet[road.kind]) continue;
    const len = polylineLength(road.points);
    if (len <= LAMP.maxGap) continue;
    const reach = corridor(road) + 3;
    const along: number[] = [];
    for (const l of world.lamps) {
      const pp = pointPolyline(l, road.points);
      if (pp.dist <= reach) along.push(pp.s);
    }
    along.sort((a, b) => a - b);
    let gap = along.length ? Math.max(along[0], len - along[along.length - 1]) : len;
    for (let i = 1; i < along.length; i++) gap = Math.max(gap, along[i] - along[i - 1]);
    maxLampGap = Math.max(maxLampGap, gap);
    if (gap > LAMP.maxGap + 1e-6) {
      const mid = road.points[Math.floor(road.points.length / 2)];
      add({ check: "lamp-gap", a: road.id, x: mid.x, z: mid.z, detail: `${gap.toFixed(1)} m between lamps (max ${LAMP.maxGap})` });
    }
  }

  // ---- 8. model scale
  for (const m of modelViolations(world.models)) add({ check: "model-scale", a: m.a, x: 0, z: 0, detail: m.detail });
  for (const b of world.buildings) {
    const spec = b.cls ? BUILDING_CLASSES[b.cls as BuildingClass] : undefined;
    if (!spec) continue;
    const ok = inRange(b.w, spec.width) && inRange(b.l, spec.length) && (b.height === undefined || inRange(b.height, spec.height));
    if (!ok) add({ check: "model-scale", a: b.id, x: b.x, z: b.z, detail: `${b.w.toFixed(1)} x ${b.l.toFixed(1)} is outside ${b.cls}` });
  }

  // ---- 9. neighbourhood buffers
  for (const d of world.districts) {
    if (!d.hasBuffer) add({ check: "district-buffer", a: d.id, x: 0, z: 0, detail: `${d.name}: no hedge, wall, green or gate marks its edge` });
    if (!d.hasSignpost) add({ check: "district-buffer", a: d.id, x: 0, z: 0, detail: `${d.name}: no signpost` });
  }
  for (const b of world.buildings) {
    if (b.district === ROOT_DISTRICT) continue;
    const r = obbRadius(b) + PLOT.bufferMin;
    for (const o of bHash.query(b.x - r, b.z - r, b.x + r, b.z + r)) {
      if (o.id <= b.id || o.district === b.district || o.district === ROOT_DISTRICT) continue;
      if (obbOverlap(b, o, PLOT.bufferMin)) add({ check: "district-buffer", a: b.id, b: o.id, x: b.x, z: b.z, detail: `${b.district} and ${o.district} are closer than ${PLOT.bufferMin} m` });
    }
  }

  // ---- 10. the street graph is connected and has no dead ends
  if (world.graph) {
    const deg = new Map<string, number>();
    const uf = new Map<string, string>();
    const root = (a: string): string => (uf.get(a) === a ? a : (uf.set(a, root(uf.get(a) as string)), uf.get(a) as string));
    for (const n of world.graph.nodes) {
      deg.set(n.id, 0);
      uf.set(n.id, n.id);
    }
    for (const e of world.graph.edges) {
      deg.set(e.a, (deg.get(e.a) ?? 0) + 1);
      deg.set(e.b, (deg.get(e.b) ?? 0) + 1);
      uf.set(root(e.a), root(e.b));
    }
    const at = new Map(world.graph.nodes.map((n) => [n.id, n]));
    for (const [id, d] of deg) if (d < 2) add({ check: "road-graph", a: id, x: at.get(id)?.x ?? 0, z: at.get(id)?.z ?? 0, detail: `dead end (degree ${d})` });
    const first = world.graph.nodes[0];
    if (first) {
      const r0 = root(first.id);
      for (const n of world.graph.nodes) if (root(n.id) !== r0) add({ check: "road-graph", a: n.id, x: n.x, z: n.z, detail: "not connected to the rest of the street graph" });
    }
  }

  // ---- 11. door aprons stay clear
  if (world.aprons) {
    const doorPaths = world.roads.filter((r) => r.kind === "path");
    for (const ap of world.aprons) {
      const r = obbRadius(ap);
      for (const b of bHash.query(ap.x - r, ap.z - r, ap.x + r, ap.z + r)) {
        if (b.id !== ap.buildingId && obbOverlap(ap, b)) add({ check: "door-apron", a: ap.buildingId, b: b.id, x: ap.x, z: ap.z, detail: "another building stands in the door apron" });
      }
      for (const p of world.props) if (pointObbDistance(ap, p) < p.r) add({ check: "door-apron", a: ap.buildingId, b: p.id, x: p.x, z: p.z, detail: `${p.kind} in the door apron` });
      world.lamps.forEach((l, i) => {
        if (pointObbDistance(ap, l) < 0.15) add({ check: "door-apron", a: ap.buildingId, b: `lamp#${i}`, x: l.x, z: l.z, detail: "lamp in the door apron" });
      });
      for (const s of sHash.query(ap.x - r, ap.z - r, ap.x + r, ap.z + r)) {
        if (s.road.kind !== "path" && segmentObbDistance(s.a, s.b, ap) < s.road.width / 2) add({ check: "door-apron", a: ap.buildingId, b: s.road.id, x: ap.x, z: ap.z, detail: `the ${s.road.kind} runs through the apron` });
      }
      void doorPaths;
    }
  }

  // ---- 5b. the sea (anything south of the waterline)
  if (world.coast) {
    const { shoreZ, margin } = world.coast;
    const wet = (x: number, z: number, r = 0) => z + r > shoreZ(x) - margin;
    for (const b of world.buildings) if (wet(b.x, b.z, obbRadius(b))) add({ check: "in-water", a: b.id, x: b.x, z: b.z, detail: "building in the sea" });
    for (const p of world.props) if (wet(p.x, p.z, p.r)) add({ check: "in-water", a: p.id, x: p.x, z: p.z, detail: `${p.kind} in the sea` });
    for (const road of world.roads) for (const p of road.points) if (wet(p.x, p.z)) add({ check: "in-water", a: road.id, x: p.x, z: p.z, detail: `${road.kind} runs into the sea` });
  }

  for (const v of p1Violations(world)) add(v);

  const counts = Object.fromEntries(CHECKS.map((c) => [c, 0])) as Record<CheckId, number>;
  for (const v of violations) counts[v.check]++;
  return {
    label: world.label,
    counts,
    violations,
    pass: violations.length === 0,
    stats: { buildings: world.buildings.length, roads: world.roads.length, props: world.props.length, lamps: world.lamps.length, roadMeters: Math.round(roadMeters), maxLampGap: Math.round(maxLampGap * 10) / 10, plots: world.plots?.length, garden: world.garden?.length, fences: world.fences?.length, stairEdges: world.roads.filter((r) => r.stairs).length },
  };
}

export function formatReport(r: AuditReport, show = 3): string {
  const lines = [`${r.pass ? "PASS" : "FAIL"}  ${r.label}  (${r.stats.buildings} buildings, ${r.stats.roads} roads, ${r.stats.roadMeters} m of road, ${r.stats.lamps} lamps, max lamp gap ${r.stats.maxLampGap} m${r.stats.plots !== undefined ? `, ${r.stats.plots} plots, ${r.stats.garden} garden pieces, ${r.stats.fences} boundaries, ${r.stats.stairEdges} stair streets` : ""})`];
  for (const c of CHECKS) {
    lines.push(`  ${r.counts[c] === 0 ? "ok  " : "FAIL"} ${c.padEnd(18)} ${r.counts[c]}`);
    for (const v of r.violations.filter((x) => x.check === c).slice(0, show)) lines.push(`         ${v.a}${v.b ? " / " + v.b : ""}: ${v.detail}`);
  }
  return lines.join("\n");
}
