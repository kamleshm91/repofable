import { describe, expect, it } from "vitest";
import { MAX_PARSE_BYTES, shouldIgnore } from "@/lib/github/ignore";
import { detectLanguage, getExtension, isEntryPointCandidate } from "@/lib/model/language";

describe("shouldIgnore", () => {
  it.each([
    "node_modules/x/index.js",
    "a/b/node_modules/x.js",
    ".git/config",
    "dist/a.js",
    "packages/web/.next/server.js",
    "build/out.js",
    "coverage/lcov.info",
    "vendor/lib.go",
    "pkg/__pycache__/m.pyc",
    "package-lock.json",
    "web/yarn.lock",
    "pnpm-lock.yaml",
    "Cargo.lock",
    "app.min.js",
    "styles.MIN.css",
    "app.js.map",
    "logo.png",
    "photo.JPG",
    "icon.svg",
    "font.woff2",
    "lib.so",
    "doc.pdf",
    "x.wasm",
  ])("ignores %s", (p) => expect(shouldIgnore(p, 100)).toBe(true));

  it.each([
    "src/index.ts",
    "README.md",
    "package.json",
    "src/distance.ts", // "dist" only matches whole directory names
    "src/build.ts",
    "docs/vendor-notes.md",
    ".github/workflows/ci.yml",
    ".gitignore",
    "minimal.js",
  ])("keeps %s", (p) => expect(shouldIgnore(p, 100)).toBe(false));

  it("drops oversized non-code but keeps oversized code", () => {
    expect(shouldIgnore("data.json", MAX_PARSE_BYTES + 1)).toBe(true);
    expect(shouldIgnore("data.json", MAX_PARSE_BYTES)).toBe(false);
    expect(shouldIgnore("huge.ts", MAX_PARSE_BYTES * 10)).toBe(false);
  });
});

describe("language helpers", () => {
  it("extracts extensions", () => {
    expect(getExtension("a.TS")).toBe("ts");
    expect(getExtension("a.test.tsx")).toBe("tsx");
    expect(getExtension(".gitignore")).toBe("");
    expect(getExtension("Makefile")).toBe("");
  });
  it("maps extensions to languages", () => {
    expect(detectLanguage("js")).toBe("javascript");
    expect(detectLanguage("mjs")).toBe("javascript");
    expect(detectLanguage("ts")).toBe("typescript");
    expect(detectLanguage("tsx")).toBe("tsx");
    expect(detectLanguage("py")).toBe("python");
    expect(detectLanguage("rs")).toBe("other");
  });
  it("recognises entry point names", () => {
    expect(isEntryPointCandidate("index.js", "javascript")).toBe(true);
    expect(isEntryPointCandidate("Main.py", "python")).toBe(true);
    expect(isEntryPointCandidate("__main__.py", "python")).toBe(true);
    expect(isEntryPointCandidate("server.ts", "typescript")).toBe(true);
    expect(isEntryPointCandidate("indexer.ts", "typescript")).toBe(false);
    expect(isEntryPointCandidate("index.html", "other")).toBe(false);
  });
});
