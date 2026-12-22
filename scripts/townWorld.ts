import { ROOT_DISTRICT } from "@/lib/audit/checks";
import type { AuditWorld } from "@/lib/audit/types";
import { ROOT, planTown } from "@/lib/town/planTown";
import { buildTerrainField } from "@/lib/town/heightfield";
import type { RepoModel } from "@/types";

/** Adapts the coastal-town plan to the audit: every edge of the street graph is one road, door paths are `path` roads. */
export function townWorld(repo: RepoModel, label: string): AuditWorld {
  const plan = planTown(repo);
  const terrain = buildTerrainField(plan);
  const dist = (d: string) => (d === ROOT ? ROOT_DISTRICT : d);
  const signs = new Set(plan.props.filter((p) => p.kind === "signpost").map((p) => p.districtId));
  const gates = new Set(plan.props.filter((p) => p.kind === "gate-arch").map((p) => p.districtId));
  return {
    label,
    bounds: plan.bounds,
    buildings: plan.buildings.map((b) => ({ id: b.id, x: b.x, z: b.z, w: b.w, l: b.l, rotationY: b.rotationY, district: dist(b.district), cls: b.cls, height: b.height })),
    roads: [
      ...plan.edges.map((e) => ({ id: e.id, kind: e.cls === "lane" ? ("lane" as const) : ("main" as const), points: [e.pa, e.pb], width: e.width, sidewalk: e.sidewalk, stairs: e.stairs })),
      ...plan.doorPaths.map((p) => ({ id: p.id, kind: "path" as const, points: [p.from, p.to], width: p.width, sidewalk: 0 })),
    ],
    props: plan.props.filter((p) => p.kind !== "lamp").map((p) => ({ id: p.id, kind: p.kind, x: p.x, z: p.z, r: p.r })),
    lamps: plan.props.filter((p) => p.kind === "lamp").map((p) => ({ x: p.x, z: p.z })),
    water: [],
    districts: plan.districts.filter((d) => d.id !== ROOT).map((d) => ({ id: d.id, name: d.name, hasSignpost: signs.has(d.id), hasBuffer: gates.has(d.id) })),
    plaza: { x: plan.plaza.cx, z: plan.plaza.cz },
    models: [],
    graph: { nodes: plan.nodes, edges: plan.edges.map((e) => ({ id: e.id, a: e.a, b: e.b })) },
    aprons: plan.buildings.map((b) => ({ ...b.apron, buildingId: b.id })),
    coast: { shoreZ: plan.coast.shoreZ, margin: 8 },
    plots: plan.plots,
    garden: plan.gardens,
    fences: plan.fences,
    terrain: { heightAt: terrain.heightAt, dominantAt: terrain.dominantAt },
    notes: [`grid ${plan.cols} x ${plan.rows} blocks, ${plan.dropped.length} item(s) dropped`, "models are checked from G5 on (the stucco kit)"],
  };
}
