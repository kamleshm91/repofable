import { ROOT_DISTRICT } from "@/lib/audit/checks";
import type { AuditWorld } from "@/lib/audit/types";
import { planVillage } from "@/lib/village/planVillage";
import type { RepoModel } from "@/types";

/** Adapts the village plan to the audit. Planned footprints are checked against the scale bible; the legacy GLBs are not (see the note). */
export function villageWorld(repo: RepoModel, label: string): AuditWorld {
  const plan = planVillage(repo);
  const signs = new Set(plan.props.filter((p) => p.kind === "signpost").map((p) => p.districtId));
  const buffered = new Set(plan.buffers.map((b) => b.districtId));
  return {
    label,
    bounds: plan.bounds,
    buildings: plan.buildings.map((b) => ({ id: b.fileId, x: b.x, z: b.z, w: b.w, l: b.l, rotationY: b.rotationY, district: b.district || ROOT_DISTRICT, cls: b.cls, height: b.height })),
    roads: plan.streets.map((s) => ({ id: s.id, kind: s.kind === "main" || s.kind === "lane" || s.kind === "path" || s.kind === "bridge" || s.kind === "ford" ? s.kind : "lane", points: s.points, width: s.width, sidewalk: s.sidewalk })),
    props: plan.props.filter((p) => p.kind !== "lamp").map((p) => ({ id: p.id, kind: p.kind, x: p.x, z: p.z, r: p.r })),
    lamps: plan.props.filter((p) => p.kind === "lamp").map((p) => ({ x: p.x, z: p.z })),
    water: [{ center: plan.river.center, halfWidth: plan.river.halfWidth }],
    districts: plan.districts.map((d) => ({ id: d.id, name: d.name, hasSignpost: signs.has(d.id), hasBuffer: buffered.has(d.id) })),
    plaza: { x: plan.plaza.x, z: plan.plaza.z },
    models: [],
    notes: [
      `planner dropped ${plan.dropped.length} item(s)${plan.dropped.length ? ": " + plan.dropped.slice(0, 3).join("; ") : ""}`,
      "planned footprints are checked against the class ranges; the 67 legacy GLBs that fail the scale test are replaced in R4 (npm run audit:legacy lists them)",
    ],
  };
}
