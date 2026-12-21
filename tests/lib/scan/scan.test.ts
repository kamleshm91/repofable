import { gzipSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { MemoryCache } from "@/lib/github/cache";
import { applyScan, buildDependencyGraph } from "@/lib/model/applyScan";
import { buildRepoModel } from "@/lib/model/buildRepoModel";
import { layoutRepo } from "@/lib/layout";
import { deepScan } from "@/lib/scan/deepScan";
import { loadScan } from "@/lib/scan/loadScan";
import { resolveImports } from "@/lib/scan/resolveImports";
import { readTar } from "@/lib/scan/tar";
import { blob } from "../../fixtures/trees";
import { fakeApi, SHA } from "../../fixtures/fakeApi";
import { setupParser } from "../parser/helpers";

/** A minimal ustar writer: enough to build archives like GitHub's, including the top-level folder and long names. */
function tarOf(files: Record<string, string>, opts: { longNames?: boolean } = {}): Uint8Array {
  const enc = new TextEncoder();
  const blocks: Uint8Array[] = [];
  const header = (name: string, size: number, type: string) => {
    const h = new Uint8Array(512);
    h.set(enc.encode(name.slice(0, 100)), 0);
    h.set(enc.encode(size.toString(8).padStart(11, "0")), 124);
    h[156] = type.charCodeAt(0);
    return h;
  };
  const pad = (data: Uint8Array) => {
    const out = new Uint8Array(Math.ceil(data.length / 512) * 512);
    out.set(data);
    return out;
  };
  blocks.push(header("owner-repo-abc123/", 0, "5"));
  for (const [path, text] of Object.entries(files)) {
    const data = enc.encode(text);
    const full = `owner-repo-abc123/${path}`;
    if (opts.longNames && full.length > 100) {
      const long = enc.encode(full + "\0");
      blocks.push(header("././@LongLink", long.length, "L"), pad(long));
    }
    blocks.push(header(full, data.length, "0"), pad(data));
  }
  blocks.push(new Uint8Array(1024));
  const total = blocks.reduce((n, b) => n + b.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const b of blocks) {
    out.set(b, at);
    at += b.length;
  }
  return out;
}

async function* chunks(bytes: Uint8Array, size = 700): AsyncGenerator<Uint8Array> {
  for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size);
}

describe("readTar", () => {
  it("streams files across odd chunk boundaries and strips the top folder", async () => {
    const tar = tarOf({ "a.txt": "hello", "dir/b.txt": "x".repeat(1500) });
    const got: Array<[string, number]> = [];
    for await (const e of readTar(chunks(tar, 333), 10_000)) got.push([e.path, e.data!.length]);
    expect(got).toEqual([["a.txt", 5], ["dir/b.txt", 1500]]);
  });
  it("reports oversize files without data, and reads GNU long names", async () => {
    const longPath = `${"deep/".repeat(30)}file.txt`;
    const tar = tarOf({ "big.bin": "y".repeat(5000), [longPath]: "ok" }, { longNames: true });
    const got: Array<[string, number | null]> = [];
    for await (const e of readTar(chunks(tar), 1000)) got.push([e.path, e.data ? e.data.length : null]);
    expect(got).toEqual([["big.bin", null], [longPath, 2]]);
  });
});

describe("resolveImports", () => {
  const files = new Set(["src/app.ts", "src/lib/util.ts", "src/lib/index.ts", "src/ui/Button.tsx", "pkg/__init__.py", "pkg/core.py", "pkg/sub/mod.py", "main.py", "pkg/sub/__init__.py"]);
  const ref = (specifier: string, external = false) => ({ specifier, external });
  const one = (from: string, spec: string) => resolveImports(from, [ref(spec, !spec.startsWith("."))], files)[0];
  it("resolves relative and aliased JS imports, including index files and ESM .js suffixes", () => {
    expect(one("src/app.ts", "./lib/util").resolvedPath).toBe("src/lib/util.ts");
    expect(one("src/app.ts", "./lib").resolvedPath).toBe("src/lib/index.ts");
    expect(one("src/lib/util.ts", "../ui/Button.js").resolvedPath).toBe("src/ui/Button.tsx");
    expect(one("src/app.ts", "@/lib/util").resolvedPath).toBe("src/lib/util.ts");
  });
  it("leaves packages and unknown files unresolved", () => {
    expect(one("src/app.ts", "react").external).toBe(true);
    expect(one("src/app.ts", "react").resolvedPath).toBeUndefined();
    expect(one("src/app.ts", "./missing").resolvedPath).toBeUndefined();
    expect(one("src/app.ts", "../../../escape").resolvedPath).toBeUndefined();
  });
  it("resolves Python relative and absolute imports of local modules", () => {
    expect(one("pkg/core.py", ".sub.mod").resolvedPath).toBe("pkg/sub/mod.py");
    expect(one("pkg/sub/mod.py", "..core").resolvedPath).toBe("pkg/core.py");
    expect(one("main.py", "pkg.core").resolvedPath).toBe("pkg/core.py");
    expect(one("main.py", "pkg").resolvedPath).toBe("pkg/__init__.py");
    expect(one("main.py", "os.path").external).toBe(true);
    expect(one("main.py", "os.path").resolvedPath).toBeUndefined();
  });
});

describe("deep scan", () => {
  beforeAll(setupParser);
  const sources: Record<string, string> = {
    "src/app.ts": `import { helper } from "./lib/util";\nimport React from "react";\nexport class App { run() {} stop() {} }\nexport function main() {}\n`,
    "src/lib/util.ts": `export function helper() {}\nexport const x = 1;\n`,
    "main.py": `from pkg import core\n\ndef go():\n    pass\n`,
    "pkg/core.py": `def a():\n    pass\n`,
    "pkg/__init__.py": "",
    "README.md": "# hi\n",
  };
  const entries = Object.keys(sources).map((p) => blob(p, sources[p].length));
  const repo = buildRepoModel(entries, { owner: "o", name: "r", ref: "main", sha: SHA, url: "https://github.com/o/r", defaultBranch: "main", fetchedAt: new Date(0).toISOString() });

  it("extracts loc, symbol counts and resolved imports from a gzipped tarball", async () => {
    const gz = gzipSync(tarOf(sources));
    const out = await deepScan(chunks(gz, 200), repo.root);
    expect(out.files["src/app.ts"].symbolCount).toBe(4); // App, run, stop, main
    expect(out.files["src/app.ts"].imports.find((i) => i.specifier === "./lib/util")?.resolvedPath).toBe("src/lib/util.ts");
    expect(out.files["src/app.ts"].imports.find((i) => i.specifier === "react")?.external).toBe(true);
    expect(out.files["main.py"].imports[0].resolvedPath).toBe("pkg/__init__.py");
    expect(out.files["README.md"]).toBeUndefined();
    expect(out.scannedFiles).toBeGreaterThanOrEqual(4);
  });

  it("applies to the model without touching ids, builds a graph, and lays out deterministically", async () => {
    const out = await deepScan(chunks(gzipSync(tarOf(sources)), 512), repo.root);
    const scan = { sha: SHA, ...out };
    const scanned = applyScan(repo, scan)!;
    expect(scanned.id).toBe(repo.id);
    expect(applyScan(repo, { ...scan, sha: "other" })).toBeNull();
    const { links, edgeCount } = buildDependencyGraph(scanned);
    expect(edgeCount).toBeGreaterThanOrEqual(2);
    const app = [...links.keys()].find((k) => k.endsWith("src/app.ts"))!;
    expect(links.get(app)!.out.some((id) => id.endsWith("src/lib/util.ts"))).toBe(true);
    const util = [...links.keys()].find((k) => k.endsWith("src/lib/util.ts"))!;
    expect(links.get(util)!.in).toContain(app);
    expect(JSON.stringify(layoutRepo(scanned))).toBe(JSON.stringify(layoutRepo(applyScan(repo, scan)!)));
    // real symbol counts reach the layout: the original model had none
    expect(JSON.stringify(layoutRepo(scanned))).not.toBe(JSON.stringify(layoutRepo(repo)));
  });

  it("caches by commit and shares one run between concurrent requests", async () => {
    const gz = gzipSync(tarOf(sources));
    let downloads = 0;
    const api = { ...fakeApi({ entries }), getTarball: async () => (downloads++, chunks(gz, 400)) };
    const cache = new MemoryCache();
    const [a, b] = await Promise.all([loadScan("https://github.com/o/r", null, { api, cache }), loadScan("https://github.com/o/r", null, { api, cache })]);
    expect(downloads).toBe(1);
    expect(a.scan).toEqual(b.scan);
    const again = await loadScan("https://github.com/o/r", null, { api, cache });
    expect(again.cached).toBe(true);
    expect(downloads).toBe(1);
  });
});
