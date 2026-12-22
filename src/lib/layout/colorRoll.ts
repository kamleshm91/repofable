import { LOOKDEV } from "@/world/lookdev";
import type { DistrictLayout, Language, LotLayout } from "@/types";
import { hash32, mulberry32 } from "./random";

// The layout schema stores lowercase hex.
const ROOFS: readonly string[] = LOOKDEV.buildings.roofs.map((c) => c.toLowerCase());
const WALLS: readonly string[] = LOOKDEV.buildings.walls.map((c) => c.toLowerCase());

/** Roof and wall for a new building: the language picks the roof family (4 of 6 times), the rest of the palette fills in. Pure, seeded by the building's rng. */
export function pickColors(language: Language, rng: () => number): { roof: string; wall: string; accent: string } {
  const family = LOOKDEV.buildings.languageRoof[language];
  const roofIdx = rng() < 0.66 ? family : Math.floor(rng() * ROOFS.length);
  const wallIdx = Math.floor(rng() * WALLS.length);
  return { roof: ROOFS[roofIdx], wall: WALLS[wallIdx], accent: ROOFS[(roofIdx + 3) % ROOFS.length] };
}

/** Signature roof tone of a top-level district: its houses carry it as the accent, and a third of its roofs use it. */
export function districtSignature(topPath: string): string {
  return ROOFS[hash32(`district:${topPath}`) % ROOFS.length];
}

const NEAR = 24;

/**
 * Second pass over the placed lots: district signature colors, then no two neighbours (within 24 units) with the same roof and wall,
 * and no neighbour with the very same roof if another tone is free. Deterministic: lots are visited in layout order.
 */
export function rollColors(lots: LotLayout[], districts: readonly DistrictLayout[]): void {
  const pathOf = new Map(districts.map((d) => [d.folderId, d.path]));
  const done: LotLayout[] = [];
  const grid = new Map<string, LotLayout[]>();
  const cell = (v: number) => Math.floor(v / NEAR);
  for (const lot of lots) {
    const top = (pathOf.get(lot.folderId) ?? "").split("/")[0] ?? "";
    const sig = districtSignature(top);
    const rng = mulberry32(hash32(`roll:${lot.fileId}`));
    if (rng() < 0.34) lot.style.roofColor = sig;
    lot.style.accentColor = sig === lot.style.roofColor ? ROOFS[(ROOFS.indexOf(sig) + 3) % ROOFS.length] : sig;
    const neighbours: LotLayout[] = [];
    for (let cx = cell(lot.x) - 1; cx <= cell(lot.x) + 1; cx++) for (let cz = cell(lot.z) - 1; cz <= cell(lot.z) + 1; cz++) for (const o of grid.get(`${cx}:${cz}`) ?? []) if (Math.hypot(o.x - lot.x, o.z - lot.z) < NEAR) neighbours.push(o);
    const roofs = new Set(neighbours.map((n) => n.style.roofColor));
    const walls = new Set(neighbours.map((n) => n.style.wallColor));
    const bad = (roof: string, wall: string) => neighbours.some((n) => n.style.roofColor === roof && n.style.wallColor === wall);
    // Walk the palettes from the building's own pick until it differs from the neighbours.
    const r0 = Math.max(0, ROOFS.indexOf(lot.style.roofColor));
    const w0 = Math.max(0, WALLS.indexOf(lot.style.wallColor));
    let best: [number, number] | null = null;
    for (let i = 0; i < ROOFS.length && !best; i++) {
      for (let j = 0; j < WALLS.length && !best; j++) {
        const roof = ROOFS[(r0 + i) % ROOFS.length];
        const wall = WALLS[(w0 + j) % WALLS.length];
        // First choice: unique roof and wall; then a unique pair.
        if (!roofs.has(roof) && !walls.has(wall)) best = [(r0 + i) % ROOFS.length, (w0 + j) % WALLS.length];
      }
    }
    for (let i = 0; i < ROOFS.length && !best; i++) {
      for (let j = 0; j < WALLS.length && !best; j++) {
        if (!bad(ROOFS[(r0 + i) % ROOFS.length], WALLS[(w0 + j) % WALLS.length])) best = [(r0 + i) % ROOFS.length, (w0 + j) % WALLS.length];
      }
    }
    if (best) {
      lot.style.roofColor = ROOFS[best[0]];
      lot.style.wallColor = WALLS[best[1]];
    }
    if (lot.style.accentColor === lot.style.roofColor) lot.style.accentColor = ROOFS[(best ? best[0] + 3 : 3) % ROOFS.length];
    done.push(lot);
    const k = `${cell(lot.x)}:${cell(lot.z)}`;
    const g = grid.get(k);
    if (g) g.push(lot);
    else grid.set(k, [lot]);
  }
}
