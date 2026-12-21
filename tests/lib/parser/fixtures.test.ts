import { beforeAll, describe, expect, it } from "vitest";
import { parseFile } from "@/lib/parser/parseFile";
import type { ParseResult } from "@/lib/parser/types";
import { allIds, expectValidRanges, fixture, outline, setupParser } from "./helpers";

beforeAll(setupParser, 30_000);

// Expected values were written by hand from the numbered fixture files, not copied from output.

describe("JavaScript fixture", () => {
  let r: ParseResult;
  beforeAll(async () => {
    r = await parseFile("javascript", fixture("sample.js"), { fileId: "F" });
  });

  it("extracts functions, classes, methods and components with exact ranges", () => {
    expect(r.parseStatus).toBe("parsed");
    expect(outline(r.symbols)).toEqual([
      "function add 12-14 exported (a, b, ...rest)",
      "function double 16-16 (x)",
      "function triple 18-20 exported (x)",
      "class Greeter 24-38 ()",
      "  method constructor 26-28 exported (name)",
      "  method greet 31-33 exported (greeting)",
      "  method create 35-35 exported ()",
      "  method handler 37-37 exported (event)",
      "class default 40-42 exported ()",
      "  method run 41-41 exported ()",
      "component Button 44-46 ({ label })",
      "function lower 48-48 ()",
    ]);
  });

  it("captures signatures and leading doc comments", () => {
    const [add, , , greeter] = r.symbols;
    expect(add.signature).toBe("export function add(a, b = 2, ...rest) {");
    expect(add.doc).toBe("Adds two numbers.\n@param {number} a");
    expect(greeter.doc).toBe("A small greeter.\nSays hello."); // adjacent // comments
    expect(greeter.children?.[1].doc).toBe("Greets.");
    expect(r.symbols[1].doc).toBeUndefined(); // a plain statement above would not count
  });

  it("builds ids from the file id, qualified name and start line", () => {
    expect(r.symbols[3].children?.[1].id).toBe("F#Greeter.greet@31");
    expect(new Set(allIds(r.symbols)).size).toBe(allIds(r.symbols).length);
  });

  it("extracts imports in source order, including require() and re-exports", () => {
    expect(r.imports).toEqual([
      { specifier: "fs", external: true, names: ["default"] },
      { specifier: "node:path", external: true, names: ["join", "resolve"] },
      { specifier: "./helpers.js", external: false, names: ["*"] },
      { specifier: "./side-effect.js", external: false },
      { specifier: "legacy-lib", external: true },
      { specifier: "./math.js", external: false, names: ["add"] },
    ]);
  });

  it("computes loc and line count", () => {
    expect(r.lineCount).toBe(50);
    expect(r.loc).toBe(39); // 50 lines minus 11 blank
    expectValidRanges(r.symbols, r.lineCount);
  });
});

describe("TypeScript fixture", () => {
  let r: ParseResult;
  beforeAll(async () => {
    r = await parseFile("typescript", fixture("sample.ts"), { fileId: "F" });
  });

  it("extracts interfaces, types, enums, abstract classes and typed functions", () => {
    expect(outline(r.symbols)).toEqual([
      "interface Shape 6-8 exported ()",
      "type Id 10-10 exported ()",
      "enum Color 12-12 exported ()",
      "class Animal 14-23 exported ()", // starts at the decorator
      "  method constructor 16-18 exported (name, age)",
      "  method area 19-19 exported ()",
      "  method hidden 20-20 (x)", // protected: not publicly visible
      "function typed 25-27 exported ({ a, b }, [c], ...rest)", // fake `this` parameter dropped
      "function arrow 29-29 exported (x)",
      "function overload 33-33 (a)", // overload signatures are not separate rooms
    ]);
  });

  it("skips decorators when taking the signature and keeps the doc", () => {
    expect(r.symbols[3].signature).toBe("export abstract class Animal implements Shape {");
    expect(r.symbols[0].doc).toBe("A shape.");
  });

  it("classifies relative, alias and package imports", () => {
    expect(r.imports).toEqual([
      { specifier: "./types", external: false, names: ["Foo"] },
      { specifier: "@/lib/util", external: false, names: ["a", "b"] },
      { specifier: "react", external: true, names: ["default", "useState"] },
    ]);
  });

  it("has valid ranges", () => expectValidRanges(r.symbols, r.lineCount));
});

describe("TSX fixture", () => {
  let r: ParseResult;
  beforeAll(async () => {
    r = await parseFile("tsx", fixture("sample.tsx"), { fileId: "F" });
  });

  it("detects React components, including memo() and forwardRef() wrappers", () => {
    expect(outline(r.symbols)).toEqual([
      "component Card 3-5 exported ({ title })",
      "component Input 7-9 exported (props, ref)",
      "component App 11-13 exported ()",
      "function helper 15-15 ()", // lowercase, no JSX
      "function Widget 17-17 exported ()", // capitalized but renders no JSX
    ]);
    expect(r.imports).toEqual([{ specifier: "react", external: true, names: ["memo", "forwardRef"] }]);
    expectValidRanges(r.symbols, r.lineCount);
  });
});

describe("Python fixture", () => {
  let r: ParseResult;
  beforeAll(async () => {
    r = await parseFile("python", fixture("sample.py"), { fileId: "F" });
  });

  it("extracts functions, classes, methods and decorated definitions", () => {
    expect(outline(r.symbols)).toEqual([
      "function top 10-15 exported (a, b, *args, c, **kwargs)",
      "function fetch 18-20 exported (url)", // range includes the decorator line
      "class Service 23-37 exported ()",
      "  method __init__ 26-27 exported (name)", // `self` dropped; dunder counts as public
      "  method label 29-31 exported ()",
      "  method _private 33-34 (flag)", // bare `*` separator dropped
      "  method make 36-37 exported (cls_arg)",
      "function _helper 40-41 ()",
    ]);
  });

  it("captures docstrings and the def line as signature", () => {
    expect(r.symbols[0].doc).toBe("Top-level function.\n\nMore detail.");
    expect(r.symbols[0].signature).toBe("def top(a, b: int = 1, *args, c, **kwargs):");
    expect(r.symbols[1].signature).toBe("async def fetch(url: str) -> str:");
    expect(r.symbols[2].doc).toBe("A service.");
  });

  it("extracts imports", () => {
    expect(r.imports).toEqual([
      { specifier: "os", external: true },
      { specifier: "os.path", external: true },
      { specifier: ".sibling", external: false, names: ["helper", "other"] },
      { specifier: ".", external: false, names: ["pkg"] },
      { specifier: "..up", external: false, names: ["*"] },
      { specifier: "typing", external: true, names: ["List"] },
    ]);
  });

  it("has valid ranges and line counts", () => {
    expect(r.lineCount).toBe(41);
    expectValidRanges(r.symbols, r.lineCount);
  });
});

describe("edge cases", () => {
  it("handles CRLF line endings with the same line numbers", async () => {
    const lf = await parseFile("typescript", fixture("sample.ts"));
    const crlf = await parseFile("typescript", fixture("sample.ts").replace(/\n/g, "\r\n"));
    expect(outline(crlf.symbols)).toEqual(outline(lf.symbols));
    expect(crlf.lineCount).toBe(lf.lineCount);
  });

  it("keeps columns correct after non-ASCII text (decorator signature)", async () => {
    const r = await parseFile("typescript", '// 🎉 héllo\n@dec("é🎉")\nclass X {\n  m() {}\n}\n');
    expect(r.symbols).toHaveLength(1);
    expect(r.symbols[0].signature).toBe("class X {");
    expect(r.symbols[0].startLine).toBe(2);
    expect(r.symbols[0].endLine).toBe(5);
    expect(r.symbols[0].doc).toBe("🎉 héllo"); // adjacent comment above the decorator, non-ASCII intact
  });

  it("ignores trailing comments on the previous statement as docs", async () => {
    const r = await parseFile("javascript", "const a = 1; // not a doc\nfunction f() {}\n");
    expect(r.symbols[0].doc).toBeUndefined();
  });

  it("does not treat a blank-line-separated comment as a doc", async () => {
    const r = await parseFile("javascript", "/** far away */\n\nfunction f() {}\n");
    expect(r.symbols[0].doc).toBeUndefined();
  });

  it("handles files with no symbols and empty files", async () => {
    const none = await parseFile("python", "x = 1\nprint(x)\n");
    expect(none).toMatchObject({ parseStatus: "parsed", symbols: [], loc: 2, lineCount: 2 });
    const empty = await parseFile("typescript", "");
    expect(empty).toMatchObject({ parseStatus: "parsed", symbols: [], loc: 0, lineCount: 0 });
  });

  it("handles several declarators in one statement", async () => {
    const r = await parseFile("javascript", "const a = () => 1,\n  b = () => 2;\n");
    expect(outline(r.symbols)).toEqual(["function a 1-1 ()", "function b 2-2 ()"]);
  });

  it("handles nested classes and functions as non-symbols", async () => {
    const r = await parseFile("javascript", "function outer() {\n  function inner() {}\n  class C {}\n}\n");
    expect(outline(r.symbols)).toEqual(["function outer 1-4 ()"]);
  });
});
