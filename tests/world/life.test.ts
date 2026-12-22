import { describe, expect, it } from "vitest";
import { layoutRepo } from "@/lib/layout";
import { hour, lookAt, stepNight } from "@/world/daynight";
import { GARDEN_FOLDERS, SHARED_FOLDERS, planDecor } from "@/world/decor";
import { PUFFS_PER_CHIMNEY, animalPose, cloudX, planAnimals, PADDOCK, planCattle, planClouds, planMeadows, planSmoke, planVillagers, puff } from "@/world/life";
import { QUALITY_SETTINGS } from "@/world/quality";
import { largeRepo, mediumRepo } from "../fixtures/repos";

const layout = layoutRepo(largeRepo());

describe("animals", () => {
  it("are deterministic, capped, and stay on their path", () => {
    const a = planAnimals(layout, 40);
    expect(a.length).toBe(40);
    expect(planAnimals(layout, 40)).toEqual(a);
    expect(planAnimals(layout, 0)).toEqual([]);
    for (const animal of a) {
      const xs = animal.path.map((p) => p.x);
      const zs = animal.path.map((p) => p.z);
      for (const t of [0, 3.7, 50, 1234.5]) {
        const p = animalPose(animal, t);
        expect(p.x).toBeGreaterThanOrEqual(Math.min(...xs) - 1.01);
        expect(p.x).toBeLessThanOrEqual(Math.max(...xs) + 1.01);
        expect(p.z).toBeGreaterThanOrEqual(Math.min(...zs) - 1.01);
        expect(p.z).toBeLessThanOrEqual(Math.max(...zs) + 1.01);
        expect(Number.isFinite(p.heading)).toBe(true);
      }
    }
  });

  it("walk continuously: a short time step moves a short distance", () => {
    for (const animal of planAnimals(layout, 20)) {
      for (let t = 0; t < 200; t += 0.5) {
        const a = animalPose(animal, t);
        const b = animalPose(animal, t + 0.5);
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(2.5);
      }
    }
  });

  it("still walk in a town with no streets, around the square", () => {
    const tiny = layoutRepo(mediumRepo());
    const a = planAnimals({ roads: [], landmarks: tiny.landmarks }, 5);
    expect(a.length).toBe(5);
  });
});

describe("smoke and clouds", () => {
  const chimneys = Array.from({ length: 50 }, (_, i) => ({ id: `f${i}`, x: i, y: 5, z: 0 }));
  it("pick a stable subset of chimneys", () => {
    const s = planSmoke(chimneys, 10);
    expect(s.length).toBe(10);
    expect(planSmoke(chimneys, 10)).toEqual(s);
    expect(planSmoke(chimneys, 0)).toEqual([]);
  });
  it("puffs rise, swell, then vanish before restarting", () => {
    const src = { x: 0, y: 10, z: 0, phase: 0 };
    let last = -Infinity;
    for (let t = 0; t < 3; t += 0.1) {
      const p = puff(src, 0, t);
      expect(p.y).toBeGreaterThanOrEqual(10);
      expect(p.scale).toBeGreaterThanOrEqual(0);
      last = Math.max(last, p.scale);
    }
    expect(last).toBeGreaterThan(0.2);
    expect(PUFFS_PER_CHIMNEY).toBeGreaterThan(0);
  });
  it("clouds drift and wrap inside the sky span", () => {
    const clouds = planClouds(layout.bounds, 8);
    expect(planClouds(layout.bounds, 8)).toEqual(clouds);
    const span = layout.bounds.width * 2.4;
    for (const c of clouds) for (const t of [0, 100, 1e5]) expect(Math.abs(cloudX(c, t, layout.bounds))).toBeLessThanOrEqual(span / 2 + 1e-6);
  });
});

describe("day and night", () => {
  it("runs from the day look to the night look, and windows only glow at night", () => {
    const day = lookAt(0);
    const night = lookAt(1);
    expect(day.windowGlow).toBe(0);
    expect(night.windowGlow).toBeGreaterThan(1);
    expect(night.sunIntensity).toBeLessThan(day.sunIntensity);
    expect(lookAt(-3)).toEqual(day);
    expect(lookAt(7)).toEqual(night);
    expect(hour.look.windowGlow).toBe(0);
  });
  it("eases toward the target, never overshoots, and settles", () => {
    let k = 0;
    for (let i = 0; i < 400; i++) {
      const next = stepNight(k, 1, 1 / 60);
      expect(next).toBeGreaterThanOrEqual(k);
      expect(next).toBeLessThanOrEqual(1);
      k = next;
    }
    expect(k).toBe(1);
  });
});

describe("decor rules", () => {
  it("puts a fountain in the square and keeps the counts inside each tier's decor budget", () => {
    for (const tier of Object.values(QUALITY_SETTINGS)) {
      const items = planDecor(layout, tier.decor);
      expect(items.length).toBeLessThanOrEqual(tier.decor);
      if (tier.decor > 0) expect(items.some((i) => i.piece === "fountain")).toBe(true);
    }
  });
  it("places wells and flowerbeds only inside matching folders", () => {
    const items = planDecor(layout, 6000);
    const byName = (names: ReadonlySet<string>) =>
      layout.districts.filter((d) => d.level > 0 && names.has((d.path.slice(d.path.lastIndexOf("/") + 1)).toLowerCase()));
    const inside = (i: { x: number; z: number }, d: (typeof layout.districts)[number]) => Math.abs(i.x - d.x) <= d.width / 2 && Math.abs(i.z - d.z) <= d.length / 2;
    for (const w of items.filter((i) => i.piece === "well")) expect(byName(SHARED_FOLDERS).some((d) => inside(w, d))).toBe(true);
    for (const f of items.filter((i) => i.piece === "flowerbed")) expect(byName(GARDEN_FOLDERS).some((d) => inside(f, d))).toBe(true);
  });
});

import { arcPoints, spread } from "@/world/arcs";
describe("dependency arcs", () => {
  it("start and end on the two roofs and rise above them", () => {
    const pts = arcPoints([0, 10, 0], [40, 6, 30]);
    expect(pts[0]).toEqual([0, 10, 0]);
    expect(pts[pts.length - 1]).toEqual([40, 6, 30]);
    expect(Math.max(...pts.map((p) => p[1]))).toBeGreaterThan(10);
    expect(arcPoints([0, 1, 0], [500, 1, 0]).every((p) => p[1] <= 1 + 60)).toBe(true); // the rise is capped
  });
  it("spread keeps an even subset in order", () => {
    const items = Array.from({ length: 100 }, (_, i) => i);
    const kept = spread(items, 10);
    expect(kept).toHaveLength(10);
    expect([...kept].sort((a, b) => a - b)).toEqual(kept);
    expect(spread(items, 500)).toEqual(items);
  });
});

describe("free-roaming animals", () => {
  const lots = layout.lots;
  const inLot = (x: number, z: number) =>
    lots.some((l) => {
      const dx = x - l.x;
      const dz = z - l.z;
      const c = Math.cos(l.rotationY);
      const s = Math.sin(l.rotationY);
      return Math.abs(dx * c - dz * s) < l.width / 2 && Math.abs(dx * s + dz * c) < l.length / 2;
    });
  it("are deterministic, and most leave the roads", () => {
    const a = planAnimals(layout, 40, { roam: true });
    expect(planAnimals(layout, 40, { roam: true })).toEqual(a);
    expect(a.length).toBe(40);
    const onRoad = new Set(layout.roads.flatMap((r) => r.points.map((p) => `${p.x},${p.z}`)));
    const off = a.filter((x) => !x.path.some((p) => onRoad.has(`${p.x},${p.z}`)));
    expect(off.length).toBeGreaterThan(20);
  });
  it("never walk through a house", () => {
    for (const animal of planAnimals(layout, 20, { roam: true })) for (let t = 0; t < 600; t += 3.1) {
      const p = animalPose(animal, t);
      expect(inLot(p.x, p.z)).toBe(false);
    }
  });
});

describe("meadows and cattle", () => {
  it("are deterministic, clear of houses, and herds stay inside their pasture", () => {
    const m = planMeadows(layout, 40);
    expect(m.length).toBeGreaterThan(5);
    expect(planMeadows(layout, 40)).toEqual(m);
    for (const p of m) for (const l of layout.lots) expect(Math.hypot(p.x - l.x, p.z - l.z)).toBeGreaterThan(Math.min(l.width, l.length) / 2);
    const herd = planCattle(m);
    expect(herd.length).toBe(m.length * 3);
    for (const c of herd) {
      const home = m[Number(c.id.split(":")[1])];
      for (const t of [0, 40, 900]) {
        const p = animalPose(c, t);
        expect(Math.hypot(p.x - home.x, p.z - home.z)).toBeLessThan(PADDOCK.hx);
      }
    }
  });

  it("keep cattle spaced so bodies never touch, at any time", () => {
    const m = planMeadows(layout, 20);
    const herd = planCattle(m);
    for (let mi = 0; mi < m.length; mi++) {
      const group = herd.filter((c) => c.id.startsWith(`cattle:${mi}:`));
      for (let t = 0; t < 2000; t += 37) {
        const ps = group.map((c) => animalPose(c, t));
        for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) expect(Math.hypot(ps[i].x - ps[j].x, ps[i].z - ps[j].z)).toBeGreaterThan(3);
      }
    }
  });
});

describe("decor beside the roads", () => {
  it("keeps trees and hedges off the streets", () => {
    const items = planDecor(layout, 6000).filter((i) => i.piece === "tree_round" || i.piece === "tree_pine" || i.piece === "bush");
    expect(items.length).toBeGreaterThan(100);
    for (const it of items.filter((_, k) => k % 4 === 0))
      for (const r of layout.roads)
        for (let i = 1; i < r.points.length; i++) {
          const a = r.points[i - 1];
          const b = r.points[i];
          const l2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1;
          const t = Math.min(1, Math.max(0, ((it.x - a.x) * (b.x - a.x) + (it.z - a.z) * (b.z - a.z)) / l2));
          expect(Math.hypot(it.x - (a.x + (b.x - a.x) * t), it.z - (a.z + (b.z - a.z) * t))).toBeGreaterThan(r.width / 2 - 1.5);
        }
  });
});

describe("townspeople spread over the street network", () => {
  const folk = planVillagers(layout, 60);
  it("walk long routes across several streets, on the footpaths", () => {
    const street = folk.filter((f) => f.lanes);
    expect(street.length).toBeGreaterThan(40);
    // Most routes turn at junctions: more than one straight segment direction.
    const turning = street.filter((f) => new Set(f.path.slice(1).map((p, i) => `${Math.sign(Math.round(p.x - f.path[i].x))},${Math.sign(Math.round(p.z - f.path[i].z))}`)).size > 1);
    expect(turning.length).toBeGreaterThan(street.length * 0.4);
    for (const f of street) expect(Math.abs(f.lanes![0])).toBeGreaterThan(0.5);
  });
  it("are not clumped: no spot has more than a handful within 20 units at the start", () => {
    const pos = folk.filter((f) => f.lanes).map((f) => animalPose(f, 0));
    let worst = 0;
    for (const a of pos) worst = Math.max(worst, pos.filter((b) => Math.hypot(a.x - b.x, a.z - b.z) < 20).length);
    expect(worst).toBeLessThanOrEqual(4);
  });
});
