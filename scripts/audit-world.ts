/**
 * npm run audit:world [-- --legacy] [-- --out dir]
 * Prints a pass/fail report for three repos (about 20, 500 and 3,000 files) and writes a top-down debug PNG per repo.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { formatReport, renderDebug, runAudit } from "@/lib/audit";
import type { AuditWorld } from "@/lib/audit";
import { largeRepo, mediumRepo, tinyRepo } from "../tests/fixtures/repos";
import { legacyWorld } from "./legacyWorld";
import { villageWorld } from "./villageWorld";
import { townWorld } from "./townWorld";

const args = process.argv.slice(2);
const legacy = args.includes("--legacy");
const river = args.includes("--village"); // the superseded river-village planner (R1)
const outDir = args.includes("--out") ? args[args.indexOf("--out") + 1] : join(process.cwd(), ".cache/audit");
mkdirSync(outDir, { recursive: true });

const repos = [
  ["tiny-20", tinyRepo],
  ["medium-500", mediumRepo],
  ["large-3000", largeRepo],
] as const;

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
