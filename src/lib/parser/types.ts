import type { ImportRef, ParseStatus, SymbolNode } from "@/types";

export interface ParseResult {
  parseStatus: Extract<ParseStatus, "parsed" | "failed" | "unsupported" | "skipped_large">;
  symbols: SymbolNode[];
  imports: ImportRef[];
  /** Non-blank lines. */
  loc: number;
  /** Physical lines; a trailing newline does not add a line. */
  lineCount: number;
  /** True when tree-sitter had to recover from syntax errors. Symbols are still extracted. */
  syntaxErrors: boolean;
}

export interface ParseOptions {
  /** Used to build symbol ids: `{fileId}#{qualifiedName}@{startLine}`. */
  fileId?: string;
}

export interface Extracted {
  symbols: SymbolNode[];
  imports: ImportRef[];
}

export interface ExtractContext {
  fileId: string;
  lineCount: number;
}
