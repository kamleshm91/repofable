/** Adapts the pre-rebuild layout (treemap + decor + street furniture) to the audit, as the walk world draws it. */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { layoutRepo } from "@/lib/layout";
import { glbBounds } from "@/lib/audit/glb";
import { modelCategory } from "@/lib/audit/modelCategory";
import type { AuditWorld } from "@/lib/audit/types";
import type { RepoModel } from "@/types";
import { planDecor } from "@/world/decor";
import { fitScale, pickAsset } from "@/world/walk/buildingKit";
import { decorToProps, planDistrictSigns, planExtras, planStreetside } from "@/world/walk/propPlan";
import { PLAYER_SCALE } from "@/world/walk/state";

export function readModels(dir = join(process.cwd(), "public/models")): AuditWorld["models"] {
  const out: AuditWorld["models"] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".glb")).sort()) {
    const category = modelCategory(f);
    if (!category) continue;
    out.push({ name: f.replace(/\.glb$/, ""), category, size: glbBounds(new Uint8Array(readFileSync(join(dir, f)))).size });
  }
  return out;
}

export function legacyWorld(repo: RepoModel, label: string): AuditWorld {
  const layout = layoutRepo(repo);
  const hallId = layout.landmarks.find((l) => l.kind === "town_hall")?.refId;
  const topOf = new Map(layout.districts.filter((d) => d.level === 1).map((d) => [d.path, d.folderId]));
  const buildings = layout.lots.map((lot) => {
    const asset = pickAsset(lot, lot.fileId === hallId);
    const s = fitScale(asset, lot);
    const top = [...topOf.keys()].find((p) => lot.folderId.startsWith(topOf.get(p) as string)) ?? "(root)";
    return { id: lot.fileId, x: lot.x, z: lot.z, w: asset.width * s, l: asset.depth * s, rotationY: lot.rotationY, district: topOf.get(top) ?? "(root)" };
  });
  const props = [...decorToProps(planDecor(layout, 4000)), ...planExtras(layout, PLAYER_SCALE)].map((p, i) => ({ id: `${p.asset}#${i}`, kind: p.asset, x: p.x, z: p.z, r: p.asset === "lamp" ? 0 : 0.6 * p.scale }));
  const street = planStreetside(layout, PLAYER_SCALE, 100000);
  const lamps = [...props.filter((p) => p.kind === "lamp"), ...street.filter((p) => p.asset === "lamp")].map((p) => ({ x: p.x, z: p.z }));
  const rest = [...props.filter((p) => p.kind !== "lamp"), ...street.filter((p) => p.asset !== "lamp").map((p, i) => ({ id: `${p.asset}~${i}`, kind: p.asset, x: p.x, z: p.z, r: 0.3 * p.scale }))];
  const signs = planDistrictSigns(layout, PLAYER_SCALE);
  const b = { minX: -layout.bounds.width / 2, minZ: -layout.bounds.depth / 2, maxX: layout.bounds.width / 2, maxZ: layout.bounds.depth / 2 };
  const square = layout.landmarks.find((l) => l.kind === "square");
  return {
    label,
    bounds: b,
    buildings,
    roads: layout.roads.map((r) => ({ id: r.id, kind: r.width >= 6 ? "main" : "lane", points: r.points, width: r.width, sidewalk: 0 })),
    props: rest,
    lamps,
    water: [],
    districts: layout.districts
      .filter((d) => d.level === 1)
      .map((d) => ({ id: d.folderId, name: d.label, hasSignpost: signs.some((s) => s.folderId === d.folderId), hasBuffer: false })),
    plaza: square ? { x: square.x, z: square.z } : null,
    models: readModels(),
    notes: ["legacy world: no river, no neighbourhood buffers exist in the layout; units are the old world units"],
  };
}
