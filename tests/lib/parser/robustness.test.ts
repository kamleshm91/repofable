import { beforeAll, describe, expect, it } from "vitest";
import { MAX_PARSE_BYTES } from "@/lib/github/ignore";
import { countLines, parseFile } from "@/lib/parser/parseFile";
import { generatePython, generateTypeScript } from "../../fixtures/parser/generate";
import { allIds, expectValidRanges, outline, setupParser } from "./helpers";

beforeAll(setupParser, 30_000);

describe("fallbacks", () => {
  it("returns no symbols for unsupported languages", async () => {
    const r = await parseFile("other", "# readme\n");
    expect(r).toMatchObject({ parseStatus: "unsupported", symbols: [], imports: [], loc: 1 });
  });

  it("skips oversized files with a single whole-file room", async () => {
    const big = "x = 1\n".repeat(MAX_PARSE_BYTES / 4);
    const r = await parseFile("python", big, { fileId: "F" });
    expect(r.parseStatus).toBe("skipped_large");
    expect(r.symbols).toHaveLength(1);
    expect(r.symbols[0]).toMatchObject({ id: "F#(file)@1", startLine: 1, endLine: r.lineCount });
  });

  it("falls back to one whole-file room when nothing can be recovered", async () => {
    const r = await parseFile("typescript", "}}} ))) {{{ @@@ ;;;\n=> => =>\n", { fileId: "F" });
    expect(r.parseStatus).toBe("failed");
    expect(r.syntaxErrors).toBe(true);
    expect(r.symbols).toHaveLength(1);
    expect(r.symbols[0]).toMatchObject({ name: "(file)", startLine: 1, endLine: 2 });
  });

  it("still extracts recoverable symbols from a file with a syntax error", async () => {
    const r = await parseFile("typescript", "export function ok(a: number) {\n  return a;\n}\n\nfunction broken( {\n");
    expect(r.parseStatus).toBe("parsed");
    expect(r.syntaxErrors).toBe(true);
    expect(outline(r.symbols)[0]).toBe("function ok 1-3 exported (a)");
    expectValidRanges(r.symbols, r.lineCount);
  });

  it("never throws, whatever the input", async () => {
    const inputs = ["\u0000\u0001\u0002", "\uD800", "def (", "class", "\n\n\n", "a".repeat(100_000), "😀".repeat(1000), "{".repeat(5000)];
    for (const lang of ["javascript", "typescript", "tsx", "python"] as const) {
      for (const src of inputs) {
        const r = await parseFile(lang, src);
        expect(["parsed", "failed", "skipped_large"]).toContain(r.parseStatus);
        expectValidRanges(r.symbols, r.lineCount);
      }
    }
  });
});

describe("countLines", () => {
  it("counts physical and non-blank lines", () => {
    expect(countLines("")).toEqual({ lineCount: 0, loc: 0 });
    expect(countLines("a")).toEqual({ lineCount: 1, loc: 1 });
    expect(countLines("a\n")).toEqual({ lineCount: 1, loc: 1 });
    expect(countLines("a\n\n  \nb\n")).toEqual({ lineCount: 4, loc: 2 });
    expect(countLines("a\r\nb\r\n")).toEqual({ lineCount: 2, loc: 2 });
  });
});

describe("generated files", () => {
  it("keeps invariant 7 and unique ids on large inputs", async () => {
    for (const [lang, src] of [
      ["typescript", generateTypeScript(2000)],
      ["python", generatePython(2000)],
    ] as const) {
      const r = await parseFile(lang, src, { fileId: "G" });
      expect(r.parseStatus).toBe("parsed");
      expect(r.lineCount).toBe(2000);
      expect(r.symbols.length).toBeGreaterThan(100);
      expectValidRanges(r.symbols, r.lineCount);
      const ids = allIds(r.symbols);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});

describe("performance", () => {
  it("parses a 2,000-line file in under 200 ms (docs/phases.md Phase 2)", async () => {
    const timings: Record<string, number> = {};
    for (const [lang, src] of [
      ["typescript", generateTypeScript(2000)],
      ["python", generatePython(2000)],
    ] as const) {
      await parseFile(lang, src); // warm-up: grammar is already loaded, this primes the JIT
      const runs: number[] = [];
      for (let i = 0; i < 7; i++) {
        const t0 = performance.now();
        await parseFile(lang, src);
        runs.push(performance.now() - t0);
      }
      runs.sort((a, b) => a - b);
      timings[lang] = runs[3]; // median
    }
    console.log("2,000-line parse medians (ms):", timings);
    for (const [lang, ms] of Object.entries(timings)) expect(ms, lang).toBeLessThan(200);
  });
});
