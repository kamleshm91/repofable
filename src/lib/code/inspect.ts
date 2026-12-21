import type { RepoModel, SymbolNode } from "@/types";

export interface SymbolRow {
  symbol: SymbolNode;
  depth: number;
}

/** Flattens the symbol tree in source order, so a list shows classes followed by their methods. */
export function flattenSymbols(symbols: readonly SymbolNode[], depth = 0): SymbolRow[] {
  const rows: SymbolRow[] = [];
  for (const symbol of symbols) {
    rows.push({ symbol, depth });
    if (symbol.children) rows.push(...flattenSymbols(symbol.children, depth + 1));
  }
  return rows;
}

export function findSymbol(symbols: readonly SymbolNode[], id: string): SymbolNode | null {
  for (const row of flattenSymbols(symbols)) if (row.symbol.id === id) return row.symbol;
  return null;
}

/** The file at the exact commit, optionally with a line range, so the link keeps working after the branch moves on. */
export function githubFileUrl(source: Pick<RepoModel["source"], "owner" | "name" | "sha">, path: string, range?: { startLine: number; endLine: number }): string {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  const base = `https://github.com/${source.owner}/${source.name}/blob/${source.sha}/${encoded}`;
  if (!range) return base;
  return range.endLine > range.startLine ? `${base}#L${range.startLine}-L${range.endLine}` : `${base}#L${range.startLine}`;
}

/** Splits text into lines the same way the parser counts them: a final newline does not add an empty line. */
export function splitLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.split(/\r\n|\r|\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

export function isLineInRange(line: number, range: { startLine: number; endLine: number } | null): boolean {
  return range !== null && line >= range.startLine && line <= range.endLine;
}

export const SYMBOL_KIND_LABEL: Record<SymbolNode["symbolKind"], string> = {
  class: "class",
  function: "function",
  method: "method",
  component: "component",
  interface: "interface",
  type: "type",
  enum: "enum",
  constant: "const",
};

/** Number of symbols shown to the user: nested ones count, the whole-file stand-in does not. */
export function symbolCount(symbols: readonly SymbolNode[]): number {
  return symbols.reduce((n, s) => n + (s.name === "(file)" ? 0 : 1) + symbolCount(s.children ?? []), 0);
}
