/**
 * npm run census [-- --quality high|medium|low]
 * Plans the walk-mode town of every cached repo model (one per repo, the newest) and of the synthetic fixtures (20, 500 and 3000 files),
 * and prints what each town gets: streets, junctions, lights, monuments, stalls, people, errands, turning circles, shrunk houses, and the
 * same per 100 files. Any tuning is judged on all of them at once, never on one repo: a feature that is right for a mid-sized Python
 * project must also be right for a 20-file toy and a 5000-file monorepo in another language.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { layoutRepo } from "@/lib/layout";
import type { RepoModel } from "@/types";
import { planIsland } from "@/world/island";
import { planJunctions } from "@/world/junctionPlan";
import { animalPose } from "@/world/life";
import { FOLK_RADIUS } from "@/world/walk/herd";
import { QUALITY_SETTINGS, type Quality } from "@/world/quality";
import { townStreets } from "@/world/streetNetwork";
import { fitBuildingsToStreets } from "@/world/walk/buildingFit";
import { fitScale, pickAsset } from "@/world/walk/buildingKit";
import { planWalkScene } from "@/world/walk/scenePlan";
import { townsfolk } from "@/world/walk/tripPlan";
import { largeRepo, mediumRepo, tinyRepo } from "../tests/fixtures/repos";

const args = process.argv.slice(2);
const quality = (args.includes("--quality") ? args[args.indexOf("--quality") + 1] : "high") as Quality;
const q = QUALITY_SETTINGS[quality];
const cacheDir = join(process.cwd(), ".cache");

// The newest cached model of each repo.
const newest = new Map<string, { file: string; t: number }>();
for (const f of readdirSync(cacheDir)) {
  const m = /^model_(.+?)@/.exec(f);
  if (!m) continue;
  const t = statSync(join(cacheDir, f)).mtimeMs;
  if (!newest.has(m[1]) || newest.get(m[1])!.t < t) newest.set(m[1], { file: f, t });
}
const repos: Array<[string, () => RepoModel]> = [
  ["fixture tiny", tinyRepo],
  ["fixture medium", mediumRepo],
  ["fixture large", largeRepo],
  ...[...newest].map(([name, { file }]) => [name.replace("_", "/"), () => (JSON.parse(readFileSync(join(cacheDir, file), "utf8")) as { value: RepoModel }).value] as [string, () => RepoModel]),
];

const rows: Array<Record<string, string | number>> = [];
for (const [name, make] of repos) {
  const t0 = performance.now();
  const repo = make();
  const layout = layoutRepo(repo, { aspect: 1470 / 800 });
  fitBuildingsToStreets(layout);
  const langs = Object.entries(repo.stats.languages).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).slice(0, 2).map(([k]) => k).join("+");
  const scene = planWalkScene(layout, q.decor, true, planIsland(layout.bounds, 0));
  const junctions = planJunctions(layout);
  const folk = townsfolk(layout, null, q.decor);
  const shrunk = layout.lots.filter((l) => {
    const a = pickAsset(l);
    return fitScale(a, l) < Math.max(2.6, Math.min(4.2, Math.min(l.width / a.width, l.length / a.depth) * 0.94)) - 1e-9;
  }).length;
  const files = layout.lots.length;
  // What you see standing at a house: residents within drawing range (FOLK_RADIUS), averaged over 40 houses spread over the town.
  const homes = layout.lots.filter((_, i) => i % Math.max(1, Math.floor(files / 40)) === 0).slice(0, 40);
  const pos = folk.map((a) => animalPose(a, 0));
  const nearby = homes.length ? homes.reduce((n, h) => n + pos.filter((p) => Math.hypot(p.x - h.x, p.z - h.z) < FOLK_RADIUS).length, 0) / homes.length : 0;
  const per = (n: number) => (files ? ((n * 100) / files).toFixed(1) : "-");
  const ring = scene.vendors.filter((v) => v.id.startsWith("ring-road")).length;
  rows.push({
    repo: name,
    lang: langs || "-",
    files,
    folders: layout.districts.length,
    streets: townStreets(layout).filter((r) => r.kind === "street").length,
    junctions: junctions.length,
    lights: junctions.filter((j) => j.signal).length,
    monuments: scene.monuments.length,
    stalls: scene.vendors.length - ring,
    ringStalls: ring,
    people: folk.length,
    "seen at a house": Math.round(nearby),
    drawn: Math.min(q.villagers, Math.round(nearby)),
    errands: folk.filter((a) => a.purpose).length,
    vehicles: scene.vplan.specs.length,
    circles: scene.circles.length,
    shrunk,
    "stalls/100": per(scene.vendors.length - ring),
    "people/100": per(folk.length),
    ms: Math.round(performance.now() - t0),
  });
}
console.log(`quality ${quality}`);
console.table(rows);
