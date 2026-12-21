import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { buildRepoModel } from "@/lib/model/buildRepoModel";
import { FOV_DEGREES, TOWN_POLAR, clampPan, mainDistrict, planCamera } from "@/world/camera";
import { districtColor } from "@/world/districtColors";
import { ARCHETYPES, groupLotsByArchetype, lotTransform } from "@/world/instances";
import { MAX_LABELS, planLabels } from "@/world/labels";
import { buildTownIndex, describeEntry, formatBytes, languageLabel } from "@/world/townIndex";
import { META, blob } from "../fixtures/trees";
import { cappedRepo, largeRepo, mediumRepo, smallRepo, tinyRepo } from "../fixtures/repos";

describe("town index and tooltip content", () => {
  it("joins every lot to the real file it stands for", () => {
    const repo = smallRepo();
    const layout = layoutRepo(repo);
    const index = buildTownIndex(repo, layout);
    expect(index.size).toBe(layout.lots.length);

    const app = index.get(`${repo.id}:src/App.tsx`)!;
    expect(app).toMatchObject({ kind: "file", name: "App.tsx", path: "src/App.tsx", bytes: 1200, language: "tsx", ext: "tsx" });
    expect(describeEntry(app)).toEqual({ title: "App.tsx", subtitle: "src/App.tsx", lines: ["TypeScript (TSX) · 1.2 KB"] });

    const readme = index.get(`${repo.id}:README.md`)!;
    expect(describeEntry(readme)).toEqual({ title: "README.md", subtitle: undefined, lines: ["Markdown · 620 B"] });
  });

  it("marks the town hall", () => {
    const repo = smallRepo();
    const index = buildTownIndex(repo, layoutRepo(repo));
    const hall = [...index.values()].filter((e) => e.isEntryPoint);
    expect(hall.map((e) => e.path)).toEqual(["src/index.ts"]);
    expect(describeEntry(hall[0]).lines).toContain("Town hall (entry point)");
  });

  it("describes collapsed collections", () => {
    const repo = cappedRepo();
    const index = buildTownIndex(repo, layoutRepo(repo));
    const collection = [...index.values()].find((e) => e.kind === "collection")!;
    expect(collection).toBeDefined();
    const text = describeEntry(collection);
    expect(text.title).toMatch(/^\+\d+ more$/);
    expect(text.lines[0]).toMatch(/files? · .* in total$/);
    expect(collection.fileCount).toBeGreaterThanOrEqual(2);
  });

  it("agrees with the repo model for every file in a large repo", () => {
    const repo = largeRepo();
    const layout = layoutRepo(repo);
    const index = buildTownIndex(repo, layout);
    for (const lot of layout.lots) {
      const e = index.get(lot.fileId);
      expect(e, lot.fileId).toBeDefined();
      expect(e?.id).toBe(lot.fileId);
      expect(`${repo.id}:${e?.path}`).toBe(lot.fileId);
      expect(e?.lot).toBe(lot);
    }
  });

  it("formats sizes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1023 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(150 * 1024)).toBe("150 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(formatBytes(3 * 1024 ** 3)).toBe("3.0 GB");
    expect(formatBytes(5000 * 1024 ** 3)).toBe("5000 GB");
  });

  it("names languages", () => {
    expect(languageLabel("python", "py")).toBe("Python");
    expect(languageLabel("other", "json")).toBe("JSON");
    expect(languageLabel("other", "zzz")).toBe(".zzz file");
    expect(languageLabel("other", "")).toBe("Other");
  });
});

describe("instances", () => {
  it("groups lots by archetype keeping order, so the array index is the instance id", () => {
    const layout = layoutRepo(mediumRepo());
    const groups = groupLotsByArchetype(layout.lots);
    expect(Object.keys(groups).sort()).toEqual([...ARCHETYPES].sort());
    expect(Object.values(groups).reduce((n, g) => n + g.length, 0)).toBe(layout.lots.length);
    for (const [archetype, lots] of Object.entries(groups)) {
      for (const lot of lots) expect(lot.style.archetype).toBe(archetype);
      const positions = lots.map((l) => layout.lots.indexOf(l));
      expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    }
  });

  it("places buildings standing on the ground at the lot's size", () => {
    const [lot] = layoutRepo(tinyRepo()).lots;
    const t = lotTransform(lot);
    expect(t.position).toEqual([lot.x, lot.height / 2, lot.z]);
    expect(t.scale).toEqual([lot.width, lot.height, lot.length]);
    expect(t.position[1] - t.scale[1] / 2).toBe(0);
  });
});

describe("camera", () => {
  it("frames the town and never allows going under the ground", () => {
    for (const bounds of [{ width: 40, depth: 30 }, { width: 450, depth: 340 }, { width: 4050, depth: 3040 }]) {
      const plan = planCamera(bounds);
      const [x, y, z] = plan.position;
      expect(y).toBeGreaterThan(0);
      const distance = Math.hypot(x, y, z);
      expect(distance).toBeGreaterThanOrEqual(plan.minDistance);
      expect(distance).toBeLessThanOrEqual(plan.maxDistance + 1e-6);
      expect(plan.maxPolarAngle).toBeLessThan(Math.PI / 2);
      expect(plan.far).toBeGreaterThan(plan.maxDistance);
      expect(plan.panLimit).toEqual({ x: bounds.width / 2, z: bounds.depth / 2 });
    }
  });

  it("uses a narrow lens and opens at the fixed 50 degree tilt, looking at the main district", () => {
    expect(FOV_DEGREES).toBe(25);
    const bounds = { width: 600, depth: 450 };
    const home = { x: -120, z: 80, radius: 90 };
    const plan = planCamera(bounds, home);
    expect(plan.target).toEqual([home.x, 0, home.z]);
    const [x, y, z] = plan.position;
    const dist = Math.hypot(x - home.x, y, z - home.z);
    expect(Math.acos(y / dist)).toBeCloseTo(TOWN_POLAR, 6);
    expect(TOWN_POLAR * (180 / Math.PI)).toBeCloseTo(50, 6);
    expect(dist).toBeLessThan(planCamera(bounds).maxDistance);
    // The whole town stays reachable by zooming out.
    expect(plan.maxDistance).toBeGreaterThan(Math.hypot(600, 450) / 2 / Math.sin((FOV_DEGREES * Math.PI) / 360));
  });

  it("picks the top-level district with the most buildings as the main one", () => {
    const d = (path: string, x: number) => ({ folderId: path, path, level: 1, x, z: 0, width: 100, length: 100, tint: 0, label: path });
    const lot = (x: number) => ({ x, z: 0 }) as never;
    const layout = {
      bounds: { width: 400, depth: 200 },
      districts: [d("a", -100), d("b", 100)],
      lots: [lot(-100), lot(90), lot(100), lot(110)],
    };
    expect(mainDistrict(layout)).toEqual({ x: 100, z: 0, radius: Math.hypot(100, 100) / 2 });
    expect(mainDistrict({ ...layout, districts: [] }).radius).toBeCloseTo(Math.hypot(400, 200) / 2);
  });

  it("opens on the district that holds the town hall, aimed most of the way to the tower", () => {
    const d = (path: string, x: number) => ({ folderId: path, path, level: 1, x, z: 0, width: 100, length: 100, tint: 0, label: path });
    const lot = (x: number) => ({ x, z: 0 }) as never;
    const layout = {
      bounds: { width: 400, depth: 200 },
      districts: [d("a", -100), d("b", 100)],
      lots: [lot(-100), lot(-90), lot(-80), lot(120)],
      landmarks: [{ id: "h", kind: "town_hall" as const, x: 130, z: 0 }],
    };
    const focus = mainDistrict(layout);
    expect(focus.x).toBeGreaterThan(100); // pulled toward the tower at 130, though "a" holds more houses
    expect(focus.x).toBeLessThanOrEqual(130);
    expect(focus.radius).toBeCloseTo(Math.hypot(100, 100) / 2);
  });

  it("clamps panning to the town", () => {
    const limit = { x: 100, z: 50 };
    expect(clampPan({ x: 10, z: -20 }, limit)).toEqual({ x: 10, z: -20 });
    expect(clampPan({ x: 500, z: -500 }, limit)).toEqual({ x: 100, z: -50 });
  });
});

describe("district colors", () => {
  it("returns valid, level-dependent colors", () => {
    const a = districtColor({ tint: 0.2, level: 1 });
    expect(a).toMatch(/^#[0-9a-f]{6}$/);
    expect(districtColor({ tint: 0.2, level: 1 })).toBe(a);
    expect(districtColor({ tint: 0.9, level: 1 })).not.toBe(a);
    expect(districtColor({ tint: 0.2, level: 5 })).not.toBe(a);
    expect(districtColor({ tint: 0.2, level: 99 })).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("labels", () => {
  it("labels the biggest districts, never the root, within the budget", () => {
    const layout = layoutRepo(largeRepo());
    const plans = planLabels(layout.districts);
    expect(plans.length).toBeLessThanOrEqual(MAX_LABELS);
    expect(plans.length).toBeGreaterThan(0);
    const labelled = new Set(plans.map((p) => p.folderId));
    expect(layout.districts.find((d) => d.level === 0 && labelled.has(d.folderId))).toBeUndefined();
    const area = (id: string) => layout.districts.filter((d) => d.folderId === id).map((d) => d.width * d.length)[0];
    const smallestLabelled = Math.min(...plans.map((p) => area(p.folderId)));
    const unlabelled = layout.districts.filter((d) => d.level >= 1 && !labelled.has(d.folderId));
    for (const d of unlabelled) expect(d.width * d.length).toBeLessThanOrEqual(smallestLabelled + 1e-9);
    expect(planLabels(layout.districts)).toEqual(plans); // deterministic
  });

  it("keeps every label inside its district and clear of every building", () => {
    for (const make of [smallRepo, mediumRepo, largeRepo]) {
      const layout = layoutRepo(make());
      const byId = new Map(layout.districts.map((d) => [d.folderId, d]));
      for (const label of planLabels(layout.districts)) {
        const d = byId.get(label.folderId)!;
        expect(label.x - label.width / 2).toBeGreaterThanOrEqual(d.x - d.width / 2 - 1e-6);
        expect(label.x + label.width / 2).toBeLessThanOrEqual(d.x + d.width / 2 + 1e-6);
        expect(label.z - label.height / 2).toBeGreaterThanOrEqual(d.z - d.length / 2 - 1e-6);
        expect(label.z + label.height / 2).toBeLessThanOrEqual(d.z + d.length / 2 + 1e-6);
        for (const lot of layout.lots) {
          const overlapX = Math.min(label.x + label.width / 2, lot.x + lot.width / 2) - Math.max(label.x - label.width / 2, lot.x - lot.width / 2);
          const overlapZ = Math.min(label.z + label.height / 2, lot.z + lot.length / 2) - Math.max(label.z - label.height / 2, lot.z - lot.length / 2);
          expect(overlapX > 1e-6 && overlapZ > 1e-6, `label ${label.text} overlaps ${lot.fileId}`).toBe(false);
        }
      }
    }
  }, 30_000); // about 2 s alone, but the suite runs files in parallel

  it("handles deep and narrow districts", () => {
    const repo = buildRepoModel(
      [blob("a/b/c/d/e/f/g/h/leaf.ts"), blob("top.ts"), ...Array.from({ length: 30 }, (_, i) => blob(`wide/d${i}/x.ts`))],
      META,
    );
    const layout = layoutRepo(repo);
    for (const p of planLabels(layout.districts)) {
      expect(p.width).toBeGreaterThan(0);
      expect(p.height).toBeGreaterThan(0);
    }
  });
});
