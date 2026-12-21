import { describe, expect, it } from "vitest";
import { hslToHex } from "@/lib/layout/color";
import { clamp, hash32, mulberry32, pick, round3 } from "@/lib/layout/random";
import { compareStrings, stableSort } from "@/lib/layout/sort";

describe("hash32", () => {
  it("matches known FNV-1a values", () => {
    expect(hash32("")).toBe(0x811c9dc5);
    expect(hash32("a")).toBe(0xe40c292c);
    expect(hash32("foobar")).toBe(0xbf9cf968);
  });
  it("is stable, unsigned and sensitive to input", () => {
    expect(hash32("src/index.ts")).toBe(hash32("src/index.ts"));
    expect(hash32("src/index.ts")).not.toBe(hash32("src/index.tsx"));
    for (const s of ["x", "日本語", "😀", "a".repeat(1000)]) {
      const h = hash32(s);
      expect(Number.isInteger(h) && h >= 0 && h < 2 ** 32).toBe(true);
    }
  });
  it("tells non-ASCII strings apart", () => {
    expect(hash32("é")).not.toBe(hash32("e"));
    expect(hash32("日")).not.toBe(hash32("本"));
  });
});

describe("mulberry32", () => {
  it("produces a fixed, reproducible sequence", () => {
    const a = mulberry32(12345);
    const b = mulberry32(12345);
    const seq = Array.from({ length: 5 }, () => a());
    expect(Array.from({ length: 5 }, () => b())).toEqual(seq);
    expect(mulberry32(12345)()).toBe(seq[0]);
    expect(mulberry32(12346)()).not.toBe(seq[0]);
  });
  it("stays in [0, 1) and is roughly uniform", () => {
    const rng = mulberry32(hash32("uniform"));
    const buckets = new Array(10).fill(0);
    for (let i = 0; i < 10_000; i++) {
      const v = rng();
      expect(v >= 0 && v < 1).toBe(true);
      buckets[Math.floor(v * 10)]++;
    }
    for (const n of buckets) expect(n).toBeGreaterThan(800);
  });
  it("pick selects items deterministically", () => {
    const items = ["a", "b", "c", "d"] as const;
    const first = Array.from({ length: 6 }, ((rng) => () => pick(rng, items))(mulberry32(7)));
    const second = Array.from({ length: 6 }, ((rng) => () => pick(rng, items))(mulberry32(7)));
    expect(first).toEqual(second);
  });
});

describe("helpers", () => {
  it("round3 and clamp", () => {
    expect(round3(1.23456)).toBe(1.235);
    expect(round3(-0.0004)).toBe(-0);
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
  });
  it("compareStrings ignores locale", () => {
    expect(compareStrings("B", "a")).toBe(-1); // code-unit order: uppercase first
    expect(compareStrings("a", "a")).toBe(0);
    expect(compareStrings("b", "a")).toBe(1);
  });
  it("stableSort keeps the original order of ties and does not mutate", () => {
    const input = [
      { k: 1, id: "a" },
      { k: 0, id: "b" },
      { k: 1, id: "c" },
      { k: 0, id: "d" },
    ];
    const out = stableSort(input, (x, y) => x.k - y.k);
    expect(out.map((x) => x.id)).toEqual(["b", "d", "a", "c"]);
    expect(input.map((x) => x.id)).toEqual(["a", "b", "c", "d"]);
  });
  it("hslToHex converts known colors", () => {
    expect(hslToHex(0, 1, 0.5)).toBe("#ff0000");
    expect(hslToHex(120, 1, 0.5)).toBe("#00ff00");
    expect(hslToHex(240, 1, 0.5)).toBe("#0000ff");
    expect(hslToHex(0, 0, 1)).toBe("#ffffff");
    expect(hslToHex(360 + 120, 1, 0.5)).toBe("#00ff00"); // hue wraps
    expect(hslToHex(-120, 1, 0.5)).toBe("#0000ff");
  });
});
