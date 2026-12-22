/**
 * npm run audit:world [-- --legacy] [-- --out dir]
 * Prints a pass/fail report for three repos (about 20, 500 and 3,000 files) and writes a top-down debug PNG per repo.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { formatReport, renderDebug, runAudit } from "@/lib/audit";
import type { AuditWorld } from "@/lib/audit";
import type { RepoModel } from "@/types";
import { largeRepo, mediumRepo, tinyRepo } from "../tests/fixtures/repos";
import { legacyWorld } from "./legacyWorld";
import { villageWorld } from "./villageWorld";
import { townWorld } from "./townWorld";
import { checkVehicleRoutes, planRoutes } from "@/lib/vehicles";
import { pointObbDistance } from "@/lib/audit/geometry";

const args = process.argv.slice(2);
const legacy = args.includes("--legacy");
const river = args.includes("--village"); // the superseded river-village planner (R1)
const outDir = args.includes("--out") ? args[args.indexOf("--out") + 1] : join(process.cwd(), ".cache/audit");
mkdirSync(outDir, { recursive: true });

// --real: the cached models of pallets/flask (227 files), vuejs/core (701) and django/django (capped, thousands of files)
const real = args.includes("--real");
const cached = (file: string) => () => (JSON.parse(readFileSync(join(process.cwd(), ".cache", file), "utf8")) as { value: RepoModel }).value;
const repos: ReadonlyArray<readonly [string, () => RepoModel]> = real
  ? [
      ["flask-227", cached("model_pallets_flask@49943b5a94413a530761350f04e896f76e8d620e_max5000.25ab7f384dcf647b.json")],
      ["vue-core-701", cached("model_vuejs_core@ea9e52cae8bf2cff3ea2c0163df772100d487ecd_max5000.66b4d8cf96b208e8.json")],
      ["django-capped", cached("model_django_django@75c356457b9c742933124e6dc2eb7422135c5c30_max5000.18221caa6ce367e7.json")],
    ]
  : [
      ["tiny-20", tinyRepo],
      ["medium-500", mediumRepo],
      ["large-3000", largeRepo],
    ];

async function main() {
  let failed = false;
  const summary: unknown[] = [];
  for (const [name, make] of repos) {
    const t0 = performance.now();
    const world: AuditWorld = legacy ? legacyWorld(make(), `legacy ${name}`) : river ? villageWorld(make(), `village ${name}`) : townWorld(make(), `town ${name}`);
    const t1 = performance.now();
    const report = runAudit(world);
    const t2 = performance.now();
    console.log(formatReport(report));
    console.log(`  plan ${Math.round(t1 - t0)} ms, audit ${Math.round(t2 - t1)} ms`);
    for (const n of world.notes) console.log(`  note: ${n}`);
    // Vehicle paths: routes on clear street stretches must clear every building by the widest vehicle's half width (zero violations required).
    const vroutes = planRoutes(
      world.roads.filter((r) => (r.kind === "main" || r.kind === "lane") && !r.stairs).map((r) => ({ id: r.id, points: r.points, width: r.width })),
      (x, z, r) => world.buildings.some((o) => pointObbDistance(o, { x, z }) < r) || world.props.some((p) => Math.hypot(p.x - x, p.z - z) < r + p.r),
    );
    const vviol = checkVehicleRoutes(vroutes, world.buildings);
    console.log(`  vehicle routes: ${vroutes.length} routes, ${Math.round(vroutes.reduce((a, r) => a + r.length, 0))} units, ${vviol.length} building violations`);
    if (vviol.length) failed = true;
    const img = renderDebug(world, report);
    const file = join(outDir, `${legacy ? "legacy" : river ? "village" : "town"}-${name}.png`);
    await sharp(Buffer.from(img.rgba), { raw: { width: img.width, height: img.height, channels: 4 } }).png().toFile(file);
    console.log(`  debug image: ${file} (${img.width}x${img.height})\n`);
    summary.push({ label: world.label, counts: report.counts, stats: report.stats });
    if (!report.pass) failed = true;
  }
  writeFileSync(join(outDir, legacy ? "legacy-summary.json" : river ? "village-summary.json" : "town-summary.json"), JSON.stringify(summary, null, 2));
  console.log(failed ? "AUDIT FAILED" : "AUDIT PASSED");
  process.exit(failed && !legacy ? 1 : 0);
}
void main();
