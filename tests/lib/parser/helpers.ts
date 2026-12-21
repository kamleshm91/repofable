import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";
import { initParser } from "@/lib/parser/init";
import type { SymbolNode } from "@/types";

export const root = process.cwd();

export const setupParser = () => initParser({ wasmBase: join(root, "public/wasm") });

export const fixture = (name: string) => readFileSync(join(root, "tests/fixtures/samples", name), "utf8");

/** One readable line per symbol, children indented: `kind name start-end [exported] (params)`. */
export function outline(symbols: SymbolNode[], indent = ""): string[] {
  return symbols.flatMap((s) => [
    `${indent}${s.symbolKind} ${s.name} ${s.startLine}-${s.endLine}${s.exported ? " exported" : ""} (${(s.params ?? []).join(", ")})`,
    ...outline(s.children ?? [], `${indent}  `),
  ]);
}

/** Invariant 7 (docs/data-model.md): ranges lie inside the file, children inside their parent. */
export function expectValidRanges(symbols: SymbolNode[], lineCount: number, parent?: SymbolNode): void {
  for (const s of symbols) {
    const label = `${s.name}@${s.startLine}-${s.endLine}`;
    expect(s.startLine, label).toBeGreaterThanOrEqual(1);
    expect(s.endLine, label).toBeGreaterThanOrEqual(s.startLine);
    expect(s.endLine, label).toBeLessThanOrEqual(Math.max(1, lineCount));
    if (parent) {
      expect(s.startLine, `${label} in ${parent.name}`).toBeGreaterThanOrEqual(parent.startLine);
      expect(s.endLine, `${label} in ${parent.name}`).toBeLessThanOrEqual(parent.endLine);
    }
    expectValidRanges(s.children ?? [], lineCount, s);
  }
}

export function allIds(symbols: SymbolNode[]): string[] {
  return symbols.flatMap((s) => [s.id, ...allIds(s.children ?? [])]);
}
