import type { Node } from "web-tree-sitter";
import { MAX_PARSE_BYTES } from "@/lib/github/ignore";
import type { Language, SymbolNode } from "@/types";
import { getParser, type ParserLanguage } from "./init";
import { extractJavaScript } from "./javascript";
import { extractPython } from "./python";
import { extractTypeScript } from "./typescript";
import type { ExtractContext, Extracted, ParseOptions, ParseResult } from "./types";

const EXTRACTORS: Record<ParserLanguage, (root: Node, ctx: ExtractContext) => Extracted> = {
  javascript: extractJavaScript,
  typescript: extractTypeScript,
  tsx: extractTypeScript,
  python: extractPython,
};

export function countLines(source: string): { lineCount: number; loc: number } {
  if (source === "") return { lineCount: 0, loc: 0 };
  const lines = source.split(/\r\n|\r|\n/);
  if (lines[lines.length - 1] === "") lines.pop(); // a final newline ends a line, it does not start one
  return { lineCount: lines.length, loc: lines.filter((l) => l.trim() !== "").length };
}

/** One room for the whole file, used whenever real symbols are unavailable (architecture section 9). */
function wholeFileSymbol(fileId: string, lineCount: number): SymbolNode {
  return {
    kind: "symbol",
    id: `${fileId}#(file)@1`,
    name: "(file)",
    symbolKind: "function",
    startLine: 1,
    endLine: Math.max(1, lineCount),
    exported: false,
  };
}

/**
 * Parses source into symbols and imports. Never throws: any failure, including a grammar that
 * cannot be loaded, degrades to a single whole-file symbol with `parseStatus: "failed"`.
 * Files with syntax errors still yield the symbols tree-sitter could recover.
 */
export async function parseFile(language: Language, source: string, options: ParseOptions = {}): Promise<ParseResult> {
  const fileId = options.fileId ?? "";
  const { lineCount, loc } = countLines(source);
  const base = { loc, lineCount, imports: [], syntaxErrors: false };

  if (language === "other") return { ...base, parseStatus: "unsupported", symbols: [] };
  // Characters undercount bytes for non-ASCII text, which is fine for a guard rail.
  if (source.length > MAX_PARSE_BYTES) {
    return { ...base, parseStatus: "skipped_large", symbols: [wholeFileSymbol(fileId, lineCount)] };
  }

  const failed = (): ParseResult => ({ ...base, parseStatus: "failed", symbols: [wholeFileSymbol(fileId, lineCount)] });
  try {
    const parser = await getParser(language);
    const tree = parser.parse(source);
    if (!tree) return failed();
    try {
      const root = tree.rootNode;
      const { symbols, imports } = EXTRACTORS[language](root, { fileId, lineCount });
      const syntaxErrors = root.hasError;
      // Recovery that found nothing in a non-trivial file is not worth trusting.
      if (syntaxErrors && symbols.length === 0 && loc > 0) return { ...failed(), syntaxErrors };
      return { ...base, parseStatus: "parsed", symbols, imports, syntaxErrors };
    } finally {
      tree.delete(); // trees live in WASM memory and are not garbage collected
    }
  } catch {
    return failed();
  }
}
