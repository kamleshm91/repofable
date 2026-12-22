/*
 * npm run audit:palette: fails when a wall, roof, accent or palette color is khaki, olive or black (src/lib/audit/palette.ts).
 * Scans the look-dev palette and every lot style of the cached real repos (flask, vue core, django).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { layoutRepo } from "@/lib/layout";
import { scanColors, type PaletteViolation } from "@/lib/audit/palette";
import { LOOKDEV } from "@/world/lookdev";
import type { RepoModel } from "@/types";

const FILES: Record<string, string> = {
  flask: "model_pallets_flask@49943b5a94413a530761350f04e896f76e8d620e_max5000.25ab7f384dcf647b.json",
  "vue-core": "model_vuejs_core@ea9e52cae8bf2cff3ea2c0163df772100d487ecd_max5000.66b4d8cf96b208e8.json",
  django: "model_django_django@75c356457b9c742933124e6dc2eb7422135c5c30_max5000.18221caa6ce367e7.json",
};

const flat = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(flat) : v && typeof v === "object" ? Object.values(v).flatMap(flat) : []);
const bad: PaletteViolation[] = [];
const pal = LOOKDEV.palette;
for (const k of ["wallPastels", "plaster", "roofTones", "foliage", "grass", "stone", "wood"] as const) bad.push(...scanColors(`palette.${k}`, flat(pal[k])));

for (const [name, file] of Object.entries(FILES)) {
  let repo: RepoModel;
  try {
    repo = (JSON.parse(readFileSync(join(process.cwd(), ".cache", file), "utf8")) as { value: RepoModel }).value;
  } catch {
    console.log(`skip ${name}: cache file missing`);
    continue;
  }
  const layout = layoutRepo(repo);
  const wall = layout.lots.map((l) => l.style.wallColor);
  const roof = layout.lots.map((l) => l.style.roofColor);
  const accent = layout.lots.map((l) => l.style.accentColor);
  bad.push(...scanColors(`${name}.wall`, wall), ...scanColors(`${name}.roof`, roof), ...scanColors(`${name}.accent`, accent));
  console.log(`${name}: ${layout.lots.length} lots, ${new Set(wall).size} wall / ${new Set(roof).size} roof / ${new Set(accent).size} accent colors`);
}
for (const b of bad) console.log(`BANNED ${b.source} ${b.color}: ${b.reason}`);
console.log(bad.length ? `${bad.length} banned color(s)` : "palette ok");
process.exit(bad.length ? 1 : 0);
