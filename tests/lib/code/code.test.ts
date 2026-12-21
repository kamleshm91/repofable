import { beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { FileCache, fetchFile } from "@/lib/client/fetchFile";
import { RepoLoadFailure } from "@/lib/client/fetchRepo";
import { MAX_HIGHLIGHT_LINES, grammarFor, highlightLines, plainLines } from "@/lib/code/highlight";
import { findSymbol, flattenSymbols, githubFileUrl, isLineInRange, splitLines } from "@/lib/code/inspect";
import { inspectFile } from "@/lib/code/inspection";
import { fixture, setupParser } from "../parser/helpers";

const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), init);

describe("symbol helpers", () => {
  const tree = [
    { kind: "symbol" as const, id: "a", name: "A", symbolKind: "class" as const, startLine: 1, endLine: 9, exported: true, children: [{ kind: "symbol" as const, id: "a.m", name: "m", symbolKind: "method" as const, startLine: 2, endLine: 4, exported: true }] },
    { kind: "symbol" as const, id: "f", name: "f", symbolKind: "function" as const, startLine: 11, endLine: 12, exported: false },
  ];
  it("flattens in source order with depth, and finds nested symbols", () => {
    expect(flattenSymbols(tree).map((r) => [r.symbol.id, r.depth])).toEqual([["a", 0], ["a.m", 1], ["f", 0]]);
    expect(findSymbol(tree, "a.m")?.name).toBe("m");
    expect(findSymbol(tree, "zzz")).toBeNull();
  });
  it("checks line ranges inclusively", () => {
    expect(isLineInRange(2, { startLine: 2, endLine: 4 })).toBe(true);
    expect(isLineInRange(4, { startLine: 2, endLine: 4 })).toBe(true);
    expect(isLineInRange(5, { startLine: 2, endLine: 4 })).toBe(false);
    expect(isLineInRange(1, null)).toBe(false);
  });
});

describe("GitHub links", () => {
  const source = { owner: "acme", name: "todo", sha: "abc1234def" };
  it("pins the commit and lines, and encodes odd path characters", () => {
    expect(githubFileUrl(source, "src/App.tsx")).toBe("https://github.com/acme/todo/blob/abc1234def/src/App.tsx");
    expect(githubFileUrl(source, "src/App.tsx", { startLine: 3, endLine: 9 })).toBe("https://github.com/acme/todo/blob/abc1234def/src/App.tsx#L3-L9");
    expect(githubFileUrl(source, "a.ts", { startLine: 5, endLine: 5 })).toBe("https://github.com/acme/todo/blob/abc1234def/a.ts#L5");
    expect(githubFileUrl(source, "dir with space/f#1?.ts")).toBe("https://github.com/acme/todo/blob/abc1234def/dir%20with%20space/f%231%3F.ts");
  });
});

describe("lines", () => {
  it("splits like the parser counts", () => {
    expect(splitLines("")).toEqual([]);
    expect(splitLines("a\nb\n")).toEqual(["a", "b"]);
    expect(splitLines("a\r\nb\rc")).toEqual(["a", "b", "c"]);
    expect(splitLines("a\n\n")).toEqual(["a", ""]);
  });
});

describe("highlighting", () => {
  it("picks grammars by language, then extension", () => {
    expect(grammarFor("tsx", "tsx")).toBe("tsx");
    expect(grammarFor("other", "md")).toBe("markdown");
    expect(grammarFor("other", "YML")).toBe("yaml");
    expect(grammarFor("other", "bin")).toBeNull();
  });

  it("returns one token row per line whose text rebuilds the source exactly", async () => {
    const source = "const x: number = 1;\n\nexport function f(a) {\n  return a + 1; // done\n}\n";
    const rows = await highlightLines(source, "typescript");
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => r.map((t) => t.text).join(""))).toEqual(splitLines(source));
    expect(rows[0].some((t) => t.color)).toBe(true); // actually colored, not the plain fallback
  });

  it("keeps markup in code as literal text", async () => {
    const hostile = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    for (const grammar of ["html", "markdown", null]) {
      const rows = await highlightLines(hostile, grammar);
      expect(rows.map((r) => r.map((t) => t.text).join("")).join("\n")).toBe(hostile);
    }
  });

  it("falls back to plain text for unknown grammars and giant files", async () => {
    expect(await highlightLines("a\nb", "cobol")).toEqual(plainLines("a\nb"));
    const many = Array.from({ length: MAX_HIGHLIGHT_LINES + 1 }, () => "x").join("\n");
    expect(await highlightLines(many, "typescript")).toHaveLength(MAX_HIGHLIGHT_LINES + 1);
    expect((await highlightLines(many, "typescript"))[0]).toEqual([{ text: "x" }]);
  });

  it("highlights Python and handles an empty file", async () => {
    const rows = await highlightLines("def f(x):\n    return x\n", "python");
    expect(rows).toHaveLength(2);
    expect(await highlightLines("", "python")).toEqual([]);
  });
});

describe("no HTML injection in the UI", () => {
  it("never uses innerHTML or dangerouslySetInnerHTML in source", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|jsx?)$/.test(n) ? [p] : [];
      });
    const offenders = walk(join(process.cwd(), "src")).filter((f) => /dangerouslySetInnerHTML|\.innerHTML|insertAdjacentHTML|codeToHtml/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});

describe("fetchFile", () => {
  const ok = { path: "a.ts", language: "typescript", content: "x", truncated: false };
  it("returns the file and encodes the query", async () => {
    const fetchImpl = vi.fn(async () => json(ok));
    expect(await fetchFile("github:a/b@abc1234", "src/a b.ts", { fetchImpl })).toEqual(ok);
    expect(fetchImpl).toHaveBeenCalledWith("/api/file?repo=github%3Aa%2Fb%40abc1234&path=src%2Fa%20b.ts", expect.anything());
  });
  it("maps errors to RepoLoadFailure", async () => {
    const binary = json({ error: { code: "BINARY_FILE", message: "binary" } }, { status: 415 });
    await expect(fetchFile("r", "p", { fetchImpl: async () => binary })).rejects.toMatchObject({ code: "BINARY_FILE" });
    await expect(fetchFile("r", "p", { fetchImpl: async () => Promise.reject(new TypeError("x")) })).rejects.toMatchObject({ code: "NETWORK" });
    await expect(fetchFile("r", "p", { fetchImpl: async () => new Response("<html>", { status: 502 }) })).rejects.toBeInstanceOf(RepoLoadFailure);
    await expect(fetchFile("r", "p", { fetchImpl: async () => json({ nope: 1 }) })).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });
});

describe("FileCache", () => {
  it("shares one load between concurrent callers and then serves from memory", async () => {
    const cache = new FileCache<string>();
    const load = vi.fn(async () => "v");
    const [a, b] = await Promise.all([cache.get("k", load), cache.get("k", load)]);
    expect([a, b]).toEqual(["v", "v"]);
    await cache.get("k", load);
    expect(load).toHaveBeenCalledTimes(1);
    expect(cache.peek("k")).toBe("v");
  });
  it("does not remember failures", async () => {
    const cache = new FileCache<string>();
    await expect(cache.get("k", async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(await cache.get("k", async () => "second try")).toBe("second try");
  });
});

describe("inspectFile", () => {
  beforeAll(setupParser);
  it("parses a fetched file and keeps the truncation flag", async () => {
    const content = fixture("sample.ts");
    const fetch = vi.fn(async () => ({ path: "sample.ts", language: "typescript" as const, content, truncated: true }));
    const result = await inspectFile("github:a/b@abc1234", { id: "f1", path: "sample.ts", language: "typescript" }, { fetchFile: fetch });
    expect(fetch).toHaveBeenCalledWith("github:a/b@abc1234", "sample.ts");
    expect(result.truncated).toBe(true);
    expect(result.content).toBe(content);
    expect(result.parse.parseStatus).toBe("parsed");
    expect(result.parse.symbols.length).toBeGreaterThan(0);
    expect(result.parse.symbols[0].id.startsWith("f1#")).toBe(true);
    // Every symbol range points at real lines of the shown text.
    const lineCount = splitLines(content).length;
    for (const { symbol } of flattenSymbols(result.parse.symbols)) {
      expect(symbol.startLine).toBeGreaterThanOrEqual(1);
      expect(symbol.endLine).toBeLessThanOrEqual(lineCount);
    }
  });
  it("gives non-code files no symbols, and propagates fetch failures", async () => {
    const md = await inspectFile("r", { id: "f", path: "README.md", language: "other" }, { fetchFile: async () => ({ path: "README.md", language: "other", content: "# hi", truncated: false }) });
    expect(md.parse.parseStatus).toBe("unsupported");
    expect(md.parse.symbols).toEqual([]);
    await expect(inspectFile("r", { id: "f", path: "x", language: "other" }, { fetchFile: async () => Promise.reject(new RepoLoadFailure("BINARY_FILE", "bin")) })).rejects.toMatchObject({ code: "BINARY_FILE" });
  });
});
