import { describe, expect, it } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { layoutRepo } from "@/lib/layout";
import { appearanceOf, drawnRoof, roofColorFor, wallColorFor } from "@/world/appearance";
import { MAX_WINDOWS_PER_LOT, facadeFor } from "@/world/facade";
import { LANGUAGE_ROOF, PALETTE } from "@/world/palette";
import { ROOF_PIECE, groupByPiece, piecesForLot, rotateOffset, type PieceName } from "@/world/pieces";
import { FPS_FLOOR, QUALITY_SETTINGS, judgeWindow, lowerQuality, pickInitialQuality, STRIKES_TO_DOWNGRADE, type Quality } from "@/world/quality";
import { buildTownIndex } from "@/world/townIndex";
import { largeRepo, mediumRepo } from "../fixtures/repos";

const palette = new Set<string>([...PALETTE.wallPastels, ...PALETTE.plaster, ...PALETTE.roofTones].map((c) => c.toLowerCase()));

function town(make = mediumRepo) {
  const repo = make();
  const layout = layoutRepo(repo);
  return { repo, layout, entries: buildTownIndex(repo, layout) };
}

describe("appearance", () => {
  it("uses only palette colors, and is deterministic", () => {
    const { layout, entries } = town(largeRepo);
    for (const lot of layout.lots) {
      const e = entries.get(lot.fileId)!;
      const a = appearanceOf(e, lot);
      expect(palette.has(a.wall.toLowerCase()), `${lot.fileId} wall ${a.wall}`).toBe(true);
      expect(palette.has(a.roof.toLowerCase())).toBe(true);
      expect(palette.has(a.accent.toLowerCase())).toBe(true);
      expect(appearanceOf(e, lot)).toEqual(a);
    }
  });

  it("keeps the layout's roof shape and archetype-driven extras", () => {
    const { layout, entries } = town(largeRepo);
    for (const lot of layout.lots) {
      const a = appearanceOf(entries.get(lot.fileId)!, lot);
      expect(a.roofShape).toBe(drawnRoof(lot.style.roofStyle, lot.style.archetype));
      expect(a.roofShape).not.toBe("flat"); // a flat roof renders as an open box, so the town never draws one
      expect(a.awning).toBe(lot.style.archetype === "shop");
      expect(a.castle).toBe(lot.style.archetype === "hall");
      expect(a.roofHeight).toBeGreaterThan(0);
      if (a.roofShape === "dome" || a.roofShape === "cone") expect(a.chimney).toBe(false);
      if (lot.style.archetype === "cottage" && a.roofShape !== "dome") expect(a.chimney).toBe(true);
    }
  });

  it("colors just over half the roofs by language, the rest cheerful red, blue, orange or yellow", () => {
    const base = { kind: "file" as const };
    const cheerful = new Set<string>([0, 1, 2, 6].map((i) => PALETTE.roofTones[i]));
    for (const [language, index] of Object.entries(LANGUAGE_ROOF)) {
      const colors = Array.from({ length: 400 }, (_, i) => roofColorFor({ ...base, language: language as never }, `f${i}`));
      const own = colors.filter((c) => c === PALETTE.roofTones[index]).length / colors.length;
      expect(own).toBeGreaterThan(0.5); // the language tone stays the biggest group
      for (const c of colors) expect(c === PALETTE.roofTones[index] || cheerful.has(c)).toBe(true);
      expect(new Set(colors).size).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps walls mostly cream plaster with some warm pastels, docs blue-white and collections rose", () => {
    const plaster = new Set<string>(PALETTE.plaster);
    const walls = Array.from({ length: 400 }, (_, i) => wallColorFor({ kind: "file", language: "python", ext: "py" }, `f${i}`));
    const share = walls.filter((c) => plaster.has(c)).length / walls.length;
    expect(share).toBeGreaterThan(0.6);
    expect(share).toBeLessThan(0.9);
    for (const c of walls) expect(plaster.has(c) || (PALETTE.wallPastels as readonly string[]).includes(c)).toBe(true);
    expect(wallColorFor({ kind: "file", language: "typescript", ext: "md" }, "x")).toBe(PALETTE.wallPastels[2]);
    expect(wallColorFor({ kind: "collection", language: null, ext: "" }, "x")).toBe(PALETTE.wallPastels[1]);
  });

  it("gives each archetype a distinct roof-height character", () => {
    const { layout, entries } = town(largeRepo);
    const ratio = (arch: string) => {
      const rs = layout.lots.filter((l) => l.style.archetype === arch && l.style.roofStyle === "gable").map((l) => appearanceOf(entries.get(l.fileId)!, l).roofHeight / Math.min(l.width, l.length));
      return rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null;
    };
    const barn = ratio("barn");
    const cabin = ratio("cabin");
    if (barn !== null && cabin !== null) expect(cabin).toBeGreaterThan(barn);
  });
});

describe("pieces", () => {
  it("builds a body and a roof for every lot, and groups instances by piece", () => {
    const { layout, entries } = town(largeRepo);
    const all = layout.lots.flatMap((lot, i) => piecesForLot(lot, i, appearanceOf(entries.get(lot.fileId)!, lot)));
    const groups = groupByPiece(all);
    expect(groups.get("body")).toHaveLength(layout.lots.length);
    // Every lot has one main roof; cross-gables, dormers and porches add more roof_gable pieces.
    const extras = layout.lots.reduce((n, lot) => {
      const a = appearanceOf(entries.get(lot.fileId)!, lot);
      return n + (a.crossGable ? 1 : 0) + (a.dormer ? 1 : 0) + (a.porch ? 1 : 0);
    }, 0);
    const roofs = (["roof_gable", "roof_hip", "roof_cone", "roof_flat", "roof_dome"] as PieceName[]).reduce((n, k) => n + (groups.get(k)?.length ?? 0), 0);
    expect(roofs).toBe(layout.lots.length + extras);
    expect(groups.get("dormer")?.length ?? 0).toBe(layout.lots.filter((lot) => appearanceOf(entries.get(lot.fileId)!, lot).dormer).length);
    expect(extras).toBeGreaterThan(0); // the seeded variation does show up in a big town
    expect(groups.get("roof_flat")).toBeUndefined();
    for (const inst of all) {
      expect(inst.scale.every((s) => s > 0 && Number.isFinite(s))).toBe(true);
      expect(inst.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(layout.lots[inst.lot]).toBeDefined();
    }
  });

  it("stands every body on the ground and every roof on its body", () => {
    const { layout, entries } = town();
    layout.lots.forEach((lot, i) => {
      const a = appearanceOf(entries.get(lot.fileId)!, lot);
      const parts = piecesForLot(lot, i, a);
      const body = parts[0];
      expect(body.position[1] - body.scale[1] / 2).toBeCloseTo(0);
      const roof = parts[1];
      expect(roof.piece).toBe(ROOF_PIECE[a.roofShape]);
      expect(roof.position[1]).toBeCloseTo(lot.height);
      // Extras stay within a roof-width of the building so nothing floats off.
      for (const p of parts.slice(2)) {
        expect(Math.abs(p.position[0] - lot.x)).toBeLessThanOrEqual(lot.width + lot.length);
        expect(Math.abs(p.position[2] - lot.z)).toBeLessThanOrEqual(lot.width + lot.length);
      }
    });
  });

  it("rotates local offsets the way three.js rotates about Y", () => {
    expect(rotateOffset(0, 1, 0)).toEqual([0, 1]);
    const [x, z] = rotateOffset(0, 1, Math.PI);
    expect(x).toBeCloseTo(0);
    expect(z).toBeCloseTo(-1);
    const [x2, z2] = rotateOffset(0, 1, Math.PI / 2);
    expect(x2).toBeCloseTo(1);
    expect(z2).toBeCloseTo(0);
  });
});

describe("facade", () => {
  it("puts one door on the front and a bounded number of windows on the walls", () => {
    const { layout } = town(largeRepo);
    for (const lot of layout.lots) {
      const items = facadeFor(lot);
      expect(items.filter((i) => i.kind === "door")).toHaveLength(1);
      expect(items.filter((i) => i.kind === "window").length).toBeLessThanOrEqual(MAX_WINDOWS_PER_LOT);
      expect(items.length).toBeGreaterThan(1);
      const door = items.find((i) => i.kind === "door")!;
      expect(door.position[1]).toBe(0);
      for (const it of items) {
        // Every item lies on the wall box (within a hair of its surface, never inside the footprint's middle).
        const dx = Math.abs(it.position[0] - lot.x) - lot.width / 2;
        const dz = Math.abs(it.position[2] - lot.z) - lot.length / 2;
        expect(Math.max(dx, dz)).toBeGreaterThanOrEqual(-0.01);
        expect(Math.max(dx, dz)).toBeLessThanOrEqual(0.01);
        expect(it.position[1]).toBeLessThanOrEqual(lot.height);
      }
    }
  });

  it("is deterministic", () => {
    const { layout } = town();
    expect(facadeFor(layout.lots[3])).toEqual(facadeFor(layout.lots[3]));
  });
});

describe("quality tiers", () => {
  it("turns features off as the tier drops", () => {
    const { high, medium, low } = QUALITY_SETTINGS;
    expect([high.ao, medium.ao, low.ao]).toEqual([true, false, false]);
    expect([high.bloom, medium.bloom, low.bloom]).toEqual([true, true, false]);
    expect([high.shadows, medium.shadows, low.shadows]).toEqual([true, true, false]);
    expect(high.dpr[1]).toBeGreaterThan(medium.dpr[1]);
    expect(medium.dpr[1]).toBeGreaterThan(low.dpr[1]);
    expect(low.nearDetail).toBe(false);
    expect(high.shadowMapSize).toBeGreaterThan(medium.shadowMapSize);
  });

  it("picks a start tier from the device", () => {
    expect(pickInitialQuality({ width: 1600, touch: false, cores: 10 })).toBe("high");
    expect(pickInitialQuality({ width: 1600, touch: true, cores: 10 })).toBe("medium");
    expect(pickInitialQuality({ width: 390, touch: false, cores: 10 })).toBe("medium");
    expect(pickInitialQuality({ width: 1600, touch: false, cores: 4 })).toBe("medium");
  });

  it("lowers the tier after repeated slow windows, never raises it, never goes below low", () => {
    let q: Quality = "high";
    let state = { strikes: 0 };
    ({ quality: q, state } = judgeWindow(q, FPS_FLOOR - 1, state));
    expect(q).toBe("high");
    expect(state.strikes).toBe(1);
    ({ quality: q, state } = judgeWindow(q, FPS_FLOOR + 20, state)); // a recovery resets the count
    expect(state.strikes).toBe(0);
    for (let i = 0; i < STRIKES_TO_DOWNGRADE; i++) ({ quality: q, state } = judgeWindow(q, 12, state));
    expect(q).toBe("medium");
    for (let i = 0; i < STRIKES_TO_DOWNGRADE; i++) ({ quality: q, state } = judgeWindow(q, 12, state));
    expect(q).toBe("low");
    for (let i = 0; i < 10; i++) ({ quality: q, state } = judgeWindow(q, 5, state));
    expect(q).toBe("low");
    ({ quality: q, state } = judgeWindow(q, 120, state));
    expect(q).toBe("low");
    expect(lowerQuality("high")).toBe("medium");
  });
});

describe("kit asset (public/models/kit.glb)", () => {
  const file = join(process.cwd(), "public/models/kit.glb");
  const buf = readFileSync(file);
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString()) as {
    meshes: Array<{ name: string; primitives: Array<{ attributes: Record<string, number>; indices: number }> }>;
    accessors: Array<{ count: number; min?: number[]; max?: number[] }>;
  };
  const piece = (name: string) => {
    const mesh = json.meshes.find((m) => m.name === name);
    if (!mesh) throw new Error(`missing piece ${name}`);
    const prim = mesh.primitives[0];
    const pos = json.accessors[prim.attributes.POSITION];
    return { tris: json.accessors[prim.indices].count / 3, attrs: Object.keys(prim.attributes), min: pos.min!, max: pos.max! };
  };

  it("contains every piece the renderer asks for, with baked vertex colors", () => {
    for (const name of ["body", "roof_gable", "roof_hip", "roof_cone", "roof_flat", "roof_dome", "chimney", "awning", "castle_tower", "window", "door", "tree_round", "tree_pine", "bush", "fence", "lamp", "stall"]) {
      const p = piece(name);
      expect(p.attrs, name).toEqual(expect.arrayContaining(["POSITION", "NORMAL", "COLOR_0"]));
    }
  });

  it("follows the unit-box conventions the instance transforms rely on", () => {
    const body = piece("body");
    // The timber trim stands a hair proud of the walls, so the box is a little over the unit cube.
    body.min.forEach((v) => expect(Math.abs(v + 0.5)).toBeLessThanOrEqual(0.02));
    body.max.forEach((v) => expect(Math.abs(v - 0.5)).toBeLessThanOrEqual(0.02));
    for (const name of ["roof_gable", "roof_hip", "roof_cone", "roof_flat", "roof_dome"]) {
      const r = piece(name);
      expect(r.min[1], name).toBeCloseTo(0);
      expect(r.max[1], name).toBeCloseTo(1);
      expect(Math.max(...r.max.filter((_, i) => i !== 1))).toBeLessThanOrEqual(0.5 + 1e-3);
    }
    expect(piece("window").min[2]).toBeCloseTo(0); // faces +z, sits on the wall
    expect(piece("door").max[1]).toBeCloseTo(1);
  });

  it("meets the triangle budgets: far view 350 per building, near view 3,000, and a small download", () => {
    const t = (n: string) => piece(n).tris;
    const archetypes: Array<{ name: string; roofs: string[]; extras: string[] }> = [
      { name: "cottage", roofs: ["roof_gable", "roof_hip"], extras: ["chimney"] },
      { name: "townhouse", roofs: ["roof_gable", "roof_flat"], extras: ["chimney"] },
      { name: "tower", roofs: ["roof_cone", "roof_dome", "roof_hip"], extras: ["chimney"] },
      { name: "barn", roofs: ["roof_gable"], extras: [] },
      { name: "hall", roofs: ["roof_hip", "roof_dome"], extras: ["castle_tower"] },
      { name: "workshop", roofs: ["roof_gable", "roof_flat"], extras: ["chimney"] },
      { name: "library", roofs: ["roof_flat", "roof_hip"], extras: [] },
      { name: "shop", roofs: ["roof_gable", "roof_hip"], extras: ["awning", "chimney"] },
      { name: "cabin", roofs: ["roof_gable", "roof_hip"], extras: ["chimney"] },
    ];
    for (const a of archetypes) {
      const far = t("body") + Math.max(...a.roofs.map(t)) + a.extras.reduce((n, e) => n + t(e), 0);
      const near = far + MAX_WINDOWS_PER_LOT * t("window") + t("door");
      expect(far, `${a.name} far`).toBeLessThanOrEqual(350);
      expect(near, `${a.name} near`).toBeLessThanOrEqual(3000);
    }
    expect(statSync(file).size).toBeLessThan(12 * 1024 * 1024);
  });
});

describe("decor", () => {
  const { layout } = town(largeRepo);
  const lotsById = layout.lots;

  it("is deterministic and respects the budget", async () => {
    const { planDecor } = await import("@/world/decor");
    const a = planDecor(layout, 500);
    expect(a.length).toBeGreaterThan(0);
    expect(a.length).toBeLessThanOrEqual(500);
    expect(planDecor(layout, 500)).toEqual(a);
    expect(planDecor(layout, 0)).toEqual([]);
  });

  it("never plants on a house", async () => {
    const { planDecor } = await import("@/world/decor");
    const violations: string[] = [];
    for (const item of planDecor(layout, 6000)) {
      if (item.piece === "lamp" || item.piece === "stall") continue;
      for (const lot of lotsById) {
        if (Math.hypot(item.x - lot.x, item.z - lot.z) < Math.hypot(lot.width, lot.length) / 2) violations.push(`${item.piece}@${item.x},${item.z}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("keeps a smaller budget inside a bigger one for the trees it thins", async () => {
    const { planDecor } = await import("@/world/decor");
    const big = new Set(planDecor(layout, 4000).map((i) => `${i.piece}@${i.x},${i.z}`));
    for (const i of planDecor(layout, 1500)) expect(big.has(`${i.piece}@${i.x},${i.z}`)).toBe(true);
  });

  it("builds a market square: a fountain, a ring of stalls clear of it, and only four lamps there", async () => {
    const { planDecor, plazaRadius, PLAZA_MAX_RADIUS } = await import("@/world/decor");
    const square = layout.landmarks.find((l) => l.kind === "square")!;
    const r = plazaRadius(layout);
    expect(r).toBeGreaterThanOrEqual(3);
    expect(r).toBeLessThanOrEqual(PLAZA_MAX_RADIUS);
    const items = planDecor(layout, 6000);
    const near = (i: { x: number; z: number }) => Math.hypot(i.x - square.x, i.z - square.z) <= r;
    const fountain = items.filter((i) => i.piece === "fountain");
    expect(fountain).toHaveLength(1);
    const stalls = items.filter((i) => i.piece === "stall");
    expect(stalls.length).toBeGreaterThanOrEqual(4);
    for (const st of stalls) {
      const d = Math.hypot(st.x - square.x, st.z - square.z);
      expect(d - st.scale[0] / 2, "stall clear of the fountain").toBeGreaterThan(fountain[0].scale[0] / 2);
      expect(d + st.scale[0] / 2, "stall inside the square").toBeLessThanOrEqual(r + 1e-6);
    }
    expect(items.filter((i) => i.piece === "lamp" && near(i))).toHaveLength(4);
  });

  it("keeps lamps few (the square's four plus one per top-level district) and trees large", async () => {
    const { planDecor } = await import("@/world/decor");
    const items = planDecor(layout, 6000);
    const topLevel = layout.districts.filter((d) => d.level === 1).length;
    expect(items.filter((i) => i.piece === "lamp").length).toBeLessThanOrEqual(4 + topLevel);
    for (const t of items.filter((i) => i.piece === "tree_round")) expect(t.scale[0]).toBeGreaterThanOrEqual(5.4 - 1e-9);
    for (const t of items.filter((i) => i.piece === "tree_pine")) expect(t.scale[0]).toBeGreaterThanOrEqual(3.5);
  });

  it("groups hedges with trees: bushes come next to a tree, a fence run, or another bush", async () => {
    const { planDecor } = await import("@/world/decor");
    const items = planDecor(layout, 6000);
    const bushes = items.filter((i) => i.piece === "bush");
    expect(bushes.length).toBeGreaterThan(0);
    const others = items.filter((i) => i.piece !== "lamp" && i.piece !== "stall");
    const lonely = bushes.filter((b) => !others.some((o) => o !== b && Math.hypot(o.x - b.x, o.z - b.z) < 7));
    expect(lonely.length / bushes.length).toBeLessThan(0.2);
  });
});

describe("landmark tower", () => {
  it("draws the entry point as a tall tower in the middle of its hall, taller than 95% of the houses", () => {
    const { layout, entries } = town(largeRepo);
    const hall = layout.lots.find((l) => l.style.archetype === "hall")!;
    const a = appearanceOf(entries.get(hall.fileId)!, hall);
    expect(a.castle).toBe(true);
    const tower = piecesForLot(hall, 0, a).find((p) => p.piece === "castle_tower")!;
    expect([tower.position[0], tower.position[2]]).toEqual([hall.x, hall.z]);
    const top = tower.position[1] + tower.scale[1];
    // Above all but the very tallest files (a ten-floor tower file can outgrow anything).
    const tops = layout.lots.filter((l) => l !== hall).map((l) => l.height + appearanceOf(entries.get(l.fileId)!, l).roofHeight).sort((x, y) => x - y);
    expect(top).toBeGreaterThan(tops[Math.floor(tops.length * 0.95)]);
    expect(tower.scale[1]).toBeGreaterThan(12);
  });
});
