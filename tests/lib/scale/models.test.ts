import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { glbBounds } from "@/lib/audit/glb";
import { modelCategory } from "@/lib/audit/modelCategory";
import { modelViolations } from "@/lib/audit/modelScale";
import { BUILDING_CLASSES, HUMAN, LAMP, MODEL_RANGES, STREET } from "@/lib/scale/bible";
import known from "./known-out-of-range.json";

const dir = join(process.cwd(), "public/models");
const models = readdirSync(dir)
  .filter((f) => f.endsWith(".glb"))
  .flatMap((f) => {
    const category = modelCategory(f);
    return category ? [{ name: f.replace(/\.glb$/, ""), category, size: glbBounds(new Uint8Array(readFileSync(join(dir, f)))).size }] : [];
  });

describe("scale bible", () => {
  it("matches the numbers in docs/scale.md", () => {
    expect(HUMAN.height).toBe(1.7);
    expect(HUMAN.door).toEqual({ height: 2.1, width: 1 });
    expect(HUMAN.storey).toBe(2.8);
    expect(STREET.main.carriageway).toBe(6);
    expect(STREET.main.sidewalk).toBe(1.5);
    expect(STREET.lane.carriageway).toBe(4);
    expect(STREET.path.carriageway).toBe(1.5);
    expect(LAMP.height).toBe(3.5);
    expect(LAMP.spacing).toEqual([12, 15]);
  });

  it("keeps every class range ordered, and classes grow from hut to manor", () => {
    for (const spec of Object.values(BUILDING_CLASSES)) {
      for (const r of [spec.width, spec.length, spec.storeys, spec.height]) expect(r.min).toBeLessThanOrEqual(r.max);
    }
    const order = ["hut", "cottage", "townhouse", "hall", "manor"] as const;
    for (let i = 1; i < order.length; i++) {
      const a = BUILDING_CLASSES[order[i - 1]];
      const b = BUILDING_CLASSES[order[i]];
      expect(b.width.max * b.length.max).toBeGreaterThan(a.width.max * a.length.max);
    }
    expect(MODEL_RANGES.sheep.longest.max).toBeLessThan(MODEL_RANGES.horse.longest.min);
  });
});

describe("model scale lineup", () => {
  it("audits the whole models folder", () => {
    expect(models.length).toBeGreaterThan(50);
  });

  // The list of legacy offenders (the M4/M5 kit was modelled at about a third of real size) may only shrink: fix a model,
  // then rerun scripts/scale-baseline.ts. A model not on the list that leaves its range fails the build.
  it("has no model outside its range except the recorded legacy ones", () => {
    const bad = modelViolations(models).map((v) => v.a);
    expect(bad.filter((n) => !known.includes(n))).toEqual([]);
  });
  it("lists no model that is already fixed", () => {
    const bad = new Set(modelViolations(models).map((v) => v.a));
    expect(known.filter((n) => !bad.has(n))).toEqual([]);
  });
});
