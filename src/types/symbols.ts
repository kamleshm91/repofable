// Mirrors docs/data-model.md section 3.
export type SymbolKind =
  | "class"
  | "function"
  | "method"
  | "component"
  | "interface"
  | "type"
  | "enum"
  | "constant";

export interface SymbolNode {
  kind: "symbol";
  id: string;
  name: string;
  symbolKind: SymbolKind;
  startLine: number;
  endLine: number;
  exported: boolean;
  params?: string[];
  signature?: string;
  doc?: string;
  complexity?: number;
  children?: SymbolNode[];
}

export interface ImportRef {
  specifier: string;
  resolvedPath?: string;
  names?: string[];
  external: boolean;
}
