import type { Node } from "web-tree-sitter";
import type { SymbolKind, SymbolNode } from "@/types";

const MAX_SIGNATURE = 200;
const MAX_DOC = 2000;

/** 1-based inclusive line range. A node ending at column 0 does not include that line. */
export function lineRange(node: Node): { startLine: number; endLine: number } {
  const startLine = node.startPosition.row + 1;
  const end = node.endPosition;
  const endLine = end.column === 0 && end.row + 1 > startLine ? end.row : end.row + 1;
  return { startLine, endLine };
}

export function firstLine(text: string): string {
  const nl = text.indexOf("\n");
  return (nl < 0 ? text : text.slice(0, nl)).trim();
}

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

export const clampSignature = (s: string) => truncate(s, MAX_SIGNATURE);
export const clampDoc = (s: string) => truncate(s, MAX_DOC);

export function makeSymbol(args: {
  fileId: string;
  qualifiedName: string;
  name: string;
  symbolKind: SymbolKind;
  range: Node;
  exported: boolean;
  params?: string[];
  signature?: string;
  doc?: string;
  children?: SymbolNode[];
}): SymbolNode {
  const { startLine, endLine } = lineRange(args.range);
  const sym: SymbolNode = {
    kind: "symbol",
    id: `${args.fileId}#${args.qualifiedName}@${startLine}`,
    name: args.name,
    symbolKind: args.symbolKind,
    startLine,
    endLine,
    exported: args.exported,
  };
  if (args.params) sym.params = args.params;
  if (args.signature) sym.signature = args.signature;
  if (args.doc) sym.doc = args.doc;
  if (args.children && args.children.length > 0) sym.children = args.children;
  return sym;
}
