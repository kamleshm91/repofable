import { obbCorners, obbOverlap, obbRadius, pointObbDistance, pointSegment, segSeg, segmentObbDistance, toLocal, SpatialHash, type Obb, type Pt } from "./geometry";
import type { AuditRoad, AuditWorld, CheckId, Violation } from "./types";

/*
 * P1 checks: plot fit with roof overhang, the garden grammar, boundary chains, and terrain (heightfield + splat map).
 * Each returns violations; `runAudit` merges them.
 */

export const ROOF_OVERHANG = 0.5;
export const SIDE_CLEARANCE = 1.5; // house wall to plot edge
export const STAIRS_ABOVE = 0.12;
const corridor = (r: AuditRoad): number => r.width / 2 + r.sidewalk;
const EPS = 0.02;

const mk = (check: CheckId, a: string, p: Pt, detail: string, b?: string): Violation => ({ check, a, b, x: p.x, z: p.z, detail });

export function p1Violations(world: AuditWorld): Violation[] {
  const out: Violation[] = [];
  const plots = world.plots ?? [];
  const roads = world.roads.filter((r) => r.kind !== "path");
  const segs: Array<{ road: AuditRoad; a: Pt; b: Pt }> = [];
  const sHash = new SpatialHash<(typeof segs)[number]>(32);
  for (const road of roads) {
    const hw = corridor(road);
    for (let i = 1; i < road.points.length; i++) {
      const s = { road, a: road.points[i - 1], b: road.points[i] };
      segs.push(s);
      sHash.insert(s, Math.min(s.a.x, s.b.x) - hw, Math.min(s.a.z, s.b.z) - hw, Math.max(s.a.x, s.b.x) + hw, Math.max(s.a.z, s.b.z) + hw);
    }
  }
  const nearSegs = (o: Obb, m: number) => {
    const r = obbRadius(o) + m;
    return sHash.query(o.x - r, o.z - r, o.x + r, o.z + r);
  };
  const buildings = new Map(world.buildings.map((b) => [b.id, b]));
  const plotOf = new Map(plots.map((p) => [p.buildingId, p]));
  const apronOf = new Map((world.aprons ?? []).map((a) => [a.buildingId, a]));
  const pathOf = new Map(world.roads.filter((r) => r.kind === "path").map((r) => [r.id, r]));

  // ---- plot-fit: lots are disjoint, off the streets, the house keeps 1.5 m at its sides, the apron is inside
  if (plots.length) {
    const h = new SpatialHash<(typeof plots)[number]>(32);
    for (const p of plots) {
      const r = obbRadius(p);
      h.insert(p, p.x - r, p.z - r, p.x + r, p.z + r);
    }
    for (const p of plots) {
      const r = obbRadius(p);
      for (const q of h.query(p.x - r, p.z - r, p.x + r, p.z + r)) if (q.id > p.id && obbOverlap(p, q, -EPS)) out.push(mk("plot-fit", p.id, p, "plots overlap", q.id));
      for (const s of nearSegs(p, 2)) if (segmentObbDistance(s.a, s.b, p) < corridor(s.road) - EPS) out.push(mk("plot-fit", p.id, p, `plot reaches into ${s.road.id}'s corridor`, s.road.id));
      const b = buildings.get(p.buildingId);
      if (!b) continue;
      const q = toLocal(p, b);
      // the house lies in the plot's frame with the same rotation, so side clearance is a difference of half widths
      const side = p.w / 2 - Math.abs(q.x) - b.w / 2;
      if (side < SIDE_CLEARANCE - EPS) out.push(mk("plot-fit", p.id, b, `side clearance ${side.toFixed(2)} m < ${SIDE_CLEARANCE} m`, b.id));
      for (const c of obbCorners({ ...b, w: b.w + 2 * ROOF_OVERHANG, l: b.l + 2 * ROOF_OVERHANG })) {
        const lc = toLocal(p, c);
        if (Math.abs(lc.x) > p.w / 2 + EPS || Math.abs(lc.z) > p.l / 2 + EPS) {
          out.push(mk("plot-fit", p.id, c, "roof overhang leaves the plot", b.id));
          break;
        }
      }
      const ap = apronOf.get(b.id);
      if (ap) for (const c of obbCorners(ap)) if (Math.abs(toLocal(p, c).x) > p.w / 2 + EPS || Math.abs(toLocal(p, c).z) > p.l / 2 + EPS) out.push(mk("plot-fit", p.id, c, "door apron leaves the plot", b.id));
    }
  }

  // ---- roof-overlap: house footprints inflated by the roof overhang (SAT on rotated rectangles)
  {
    const roofs = world.buildings.map((b) => ({ ...b, w: b.w + 2 * ROOF_OVERHANG, l: b.l + 2 * ROOF_OVERHANG }));
    const h = new SpatialHash<(typeof roofs)[number]>(32);
    for (const r of roofs) {
      const rr = obbRadius(r);
      h.insert(r, r.x - rr, r.z - rr, r.x + rr, r.z + rr);
    }
    for (const r of roofs) {
      const rr = obbRadius(r);
      for (const q of h.query(r.x - rr, r.z - rr, r.x + rr, r.z + rr)) if (q.id > r.id && obbOverlap(r, q)) out.push(mk("roof-overlap", r.id, r, "roofs intersect", q.id));
      for (const s of nearSegs(r, 2)) if (segmentObbDistance(s.a, s.b, r) < s.road.width / 2) out.push(mk("roof-overlap", r.id, r, `roof hangs over the carriageway of ${s.road.id}`, s.road.id));
    }
  }

  // ---- garden: every piece in its plot, clear of the house, the apron, the path, the boundary and its neighbours
  const garden = world.garden ?? [];
  const fenceOf = new Map((world.fences ?? []).map((f) => [f.plotId, f]));
  if (garden.length) {
    const gh = new SpatialHash<(typeof garden)[number]>(8);
    for (const g of garden) {
      const r = obbRadius(g);
      gh.insert(g, g.x - r, g.z - r, g.x + r, g.z + r);
    }
    for (const g of garden) {
      const r = obbRadius(g);
      const b = buildings.get(g.buildingId);
      const plot = plotOf.get(g.buildingId);
      if (!b || !plot) continue;
      for (const c of obbCorners(g)) {
        const lc = toLocal(plot, c);
        if (Math.abs(lc.x) > plot.w / 2 + EPS || Math.abs(lc.z) > plot.l / 2 + EPS) {
          out.push(mk("garden", g.id, g, `${g.kind} leaves its plot`));
          break;
        }
      }
      const body = g.kind === "tree" ? { ...b, w: b.w + 2 * ROOF_OVERHANG, l: b.l + 2 * ROOF_OVERHANG } : b;
      if (obbOverlap(g, body, g.kind === "doormat" ? 0 : 0.1 - EPS)) out.push(mk("garden", g.id, g, `${g.kind} touches the house`, b.id));
      const ap = apronOf.get(b.id);
      if (ap) {
        if (g.kind === "doormat") {
          if (pointObbDistance(ap, g) > 0) out.push(mk("garden", g.id, g, "door mat is not in the apron"));
        } else if (obbOverlap(g, ap, 0.8 - EPS)) out.push(mk("garden", g.id, g, `${g.kind} within 0.8 m of the door apron`, b.id));
      }
      const path = pathOf.get(`path:${b.id}`);
      if (path && g.kind !== "doormat") for (let i = 1; i < path.points.length; i++) if (segmentObbDistance(path.points[i - 1], path.points[i], g) < path.width / 2) out.push(mk("garden", g.id, g, `${g.kind} on the door path`));
      const f = fenceOf.get(plot.id);
      if (f) for (let i = 1; i < f.pts.length; i++) if (segmentObbDistance(f.pts[i - 1], f.pts[i], g) < 0.6 + f.thickness / 2 - EPS) out.push(mk("garden", g.id, g, `${g.kind} within 0.6 m of the boundary`, f.id));
      for (const s of nearSegs(g, 2)) if (segmentObbDistance(s.a, s.b, g) < corridor(s.road)) out.push(mk("garden", g.id, g, `${g.kind} on the street ${s.road.id}`));
      for (const q of gh.query(g.x - r, g.z - r, g.x + r, g.z + r)) if (q.id > g.id && q.kind !== "doormat" && g.kind !== "doormat" && obbOverlap(g, q, 0.05)) out.push(mk("garden", g.id, g, `${g.kind} overlaps ${q.kind}`, q.id));
      if (world.coast && g.z + r > world.coast.shoreZ(g.x) - world.coast.margin) out.push(mk("garden", g.id, g, `${g.kind} in the sea`));
    }
  }

  // ---- fence: one closed chain per plot, gate on the door path, no stubs, no crossings
  const fences = world.fences ?? [];
  if (fences.length) {
    const fseg: Array<{ f: (typeof fences)[number]; a: Pt; b: Pt }> = [];
    const fh = new SpatialHash<(typeof fseg)[number]>(16);
    for (const f of fences) {
      for (let i = 1; i < f.pts.length; i++) {
        const s = { f, a: f.pts[i - 1], b: f.pts[i] };
        fseg.push(s);
        fh.insert(s, Math.min(s.a.x, s.b.x) - 1, Math.min(s.a.z, s.b.z) - 1, Math.max(s.a.x, s.b.x) + 1, Math.max(s.a.z, s.b.z) + 1);
      }
    }
    for (const p of plots) if (!fenceOf.has(p.id)) out.push(mk("fence", p.id, p, "plot has no boundary"));
    for (const f of fences) {
      const plot = plots.find((p) => p.id === f.plotId);
      const first = f.pts[0];
      const last = f.pts[f.pts.length - 1];
      if (f.pts.length < 6) out.push(mk("fence", f.id, first, "boundary chain too short to close around the plot"));
      if (Math.abs(Math.hypot(first.x - last.x, first.z - last.z) - f.gate.width) > 0.05) out.push(mk("fence", f.id, first, "gate posts are not one gate width apart"));
      const mid = { x: (first.x + last.x) / 2, z: (first.z + last.z) / 2 };
      if (Math.hypot(mid.x - f.gate.x, mid.z - f.gate.z) > 0.05) out.push(mk("fence", f.id, mid, "gate is not between its posts"));
      const path = plot ? pathOf.get(`path:${plot.buildingId}`) : undefined;
      if (path) {
        const d = pointSegment(f.gate, path.points[0], path.points[1]).dist;
        if (d > 0.1) out.push(mk("fence", f.id, f.gate, `gate is ${d.toFixed(2)} m off the door path`));
        for (const s of fseg) if (s.f === f && segmentObbDistance(s.a, s.b, { x: (path.points[0].x + path.points[1].x) / 2, z: (path.points[0].z + path.points[1].z) / 2, w: path.width, l: Math.hypot(path.points[1].x - path.points[0].x, path.points[1].z - path.points[0].z), rotationY: Math.atan2(path.points[1].x - path.points[0].x, path.points[1].z - path.points[0].z) }) < 0.05) out.push(mk("fence", f.id, f.gate, "boundary runs across the door path"));
      }
      for (let i = 1; i < f.pts.length; i++) {
        const a = f.pts[i - 1];
        const b = f.pts[i];
        if (Math.hypot(b.x - a.x, b.z - a.z) < 0.5) out.push(mk("fence", f.id, a, "fence stub shorter than 0.5 m"));
        const bd = plot ? buildings.get(plot.buildingId) : undefined;
        if (bd && segmentObbDistance(a, b, bd) < 0.3) out.push(mk("fence", f.id, a, "boundary touches the house", bd.id));
        for (const s of sHash.query(Math.min(a.x, b.x) - 8, Math.min(a.z, b.z) - 8, Math.max(a.x, b.x) + 8, Math.max(a.z, b.z) + 8)) {
          const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 1));
          for (let k = 0; k <= n; k++) {
            const q = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
            if (pointSegment(q, s.a, s.b).dist < corridor(s.road)) {
              out.push(mk("fence", f.id, q, `boundary on the street ${s.road.id}`));
              k = n + 1;
            }
          }
        }
        for (const s of fh.query(Math.min(a.x, b.x) - 1, Math.min(a.z, b.z) - 1, Math.max(a.x, b.x) + 1, Math.max(a.z, b.z) + 1)) if (s.f.id > f.id && segSeg(a, b, s.a, s.b)) out.push(mk("fence", f.id, a, "boundaries cross", s.f.id));
      }
    }
  }

  // ---- terrain: stamped heightfield and splat map agree with the plan
  const t = world.terrain;
  if (t) {
    for (const b of world.buildings) {
      if (b.cls === "town_hall") continue;
      let lo = Infinity;
      let hi = -Infinity;
      for (const c of [...obbCorners(b), { x: b.x, z: b.z }]) {
        const h = t.heightAt(c.x, c.z);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
      if (hi - lo > 0.3) out.push(mk("terrain", b.id, b, `ground under the house varies ${(hi - lo).toFixed(2)} m (limit 0.3)`));
    }
    for (const r of roads) {
      if (r.kind === "bridge" || r.kind === "ford") continue;
      for (let i = 1; i < r.points.length; i++) {
        const a = r.points[i - 1];
        const b = r.points[i];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        const step = 8;
        let worst = 0;
        for (let s = 0; s + step <= len + 1e-6; s += 2) {
          const p0 = { x: a.x + ((b.x - a.x) * s) / len, z: a.z + ((b.z - a.z) * s) / len };
          const p1 = { x: a.x + ((b.x - a.x) * (s + step)) / len, z: a.z + ((b.z - a.z) * (s + step)) / len };
          worst = Math.max(worst, Math.abs(t.heightAt(p1.x, p1.z) - t.heightAt(p0.x, p0.z)) / step);
        }
        if (!r.stairs && worst > STAIRS_ABOVE + 0.03) out.push(mk("terrain", r.id, a, `road slope ${(worst * 100).toFixed(1)} % over 8 m without stairs (limit ${STAIRS_ABOVE * 100} %)`));
        // splat: the centerline is painted as road or cobble
        for (let s = 4; s < len; s += 10) {
          const p = { x: a.x + ((b.x - a.x) * s) / len, z: a.z + ((b.z - a.z) * s) / len };
          const d = t.dominantAt(p.x, p.z);
          if (d !== "road" && d !== "cobble") {
            out.push(mk("terrain", r.id, p, `splat map shows ${d} under the street`));
            break;
          }
        }
      }
    }
    for (const g of garden) if ((g.kind === "flowerbed" || g.kind === "veg-patch") && t.dominantAt(g.x, g.z) !== "dirt") out.push(mk("terrain", g.id, g, `${g.kind} is not painted as dirt`));
  }
  return out;
}
