import type { Node } from "web-tree-sitter";
import type { ImportRef, SymbolNode } from "@/types";
import type { ExtractContext, Extracted } from "./types";
import { clampDoc, clampSignature, firstLine, makeSymbol } from "./util";

const SELF_NAMES = new Set(["self", "cls"]);

function paramName(p: Node): string | null {
  switch (p.type) {
    case "identifier":
      return p.text;
    case "default_parameter":
    case "typed_default_parameter":
      return p.childForFieldName("name")?.text ?? null;
    case "typed_parameter": {
      // `*args: int` nests a splat pattern; `a: int` has a bare identifier.
      const inner = p.namedChildren.find((c) => c.type !== "type");
      return inner ? paramName(inner) : null;
    }
    case "list_splat_pattern":
      return `*${p.namedChild(0)?.text ?? ""}`;
    case "dictionary_splat_pattern":
      return `**${p.namedChild(0)?.text ?? ""}`;
    default:
      return null; // bare `*` and `/` separators, comments
  }
}

function paramsOf(fn: Node, isMethod: boolean): string[] {
  const list = fn.childForFieldName("parameters");
  const names = (list?.namedChildren ?? []).flatMap((p) => {
    const n = paramName(p);
    return n ? [n] : [];
  });
  // The implicit receiver is noise in a room's parameter list.
  return isMethod && names.length > 0 && SELF_NAMES.has(names[0]) ? names.slice(1) : names;
}

/** Like `inspect.cleandoc`: trim the first line, dedent the rest, drop blank edges. */
function cleanDoc(raw: string): string {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const rest = lines.slice(1).filter((l) => l.trim() !== "");
  const indent = rest.length ? Math.min(...rest.map((l) => l.length - l.trimStart().length)) : 0;
  return [lines[0].trim(), ...lines.slice(1).map((l) => l.slice(indent).trimEnd())].join("\n").trim();
}

function docstringOf(def: Node): string | undefined {
  const first = def.childForFieldName("body")?.namedChild(0);
  const str = first?.type === "expression_statement" ? first.namedChild(0) : null;
  if (!str || str.type !== "string") return undefined;
  const content = str.namedChildren.filter((c) => c.type === "string_content").map((c) => c.text).join("");
  const doc = cleanDoc(content);
  return doc ? clampDoc(doc) : undefined;
}

/** The `def`/`class` line, not a decorator line above it. */
function signatureOf(def: Node): string {
  return clampSignature(firstLine(def.text));
}

const isPublic = (name: string) => !name.startsWith("_") || (name.startsWith("__") && name.endsWith("__"));

function definitionOf(stmt: Node): { def: Node; anchor: Node } | null {
  if (stmt.type === "decorated_definition") {
    const def = stmt.childForFieldName("definition");
    return def ? { def, anchor: stmt } : null;
  }
  return stmt.type === "function_definition" || stmt.type === "class_definition" ? { def: stmt, anchor: stmt } : null;
}

function classSymbol(ctx: ExtractContext, def: Node, anchor: Node): SymbolNode | null {
  const name = def.childForFieldName("name")?.text;
  if (!name) return null;
  const methods: SymbolNode[] = [];
  for (const member of def.childForFieldName("body")?.namedChildren ?? []) {
    const d = definitionOf(member);
    if (!d || d.def.type !== "function_definition") continue;
    const mName = d.def.childForFieldName("name")?.text;
    if (!mName) continue;
    methods.push(
      makeSymbol({
        fileId: ctx.fileId,
        qualifiedName: `${name}.${mName}`,
        name: mName,
        symbolKind: "method",
        range: d.anchor,
        exported: isPublic(mName),
        params: paramsOf(d.def, true),
        signature: signatureOf(d.def),
        doc: docstringOf(d.def),
      }),
    );
  }
  return makeSymbol({
    fileId: ctx.fileId,
    qualifiedName: name,
    name,
    symbolKind: "class",
    range: anchor,
    // Python has no export keyword: "exported" means public by naming convention.
    exported: isPublic(name),
    signature: signatureOf(def),
    doc: docstringOf(def),
    children: methods,
  });
}

function functionSymbol(ctx: ExtractContext, def: Node, anchor: Node): SymbolNode | null {
  const name = def.childForFieldName("name")?.text;
  if (!name) return null;
  return makeSymbol({
    fileId: ctx.fileId,
    qualifiedName: name,
    name,
    symbolKind: "function",
    range: anchor,
    exported: isPublic(name),
    params: paramsOf(def, false),
    signature: signatureOf(def),
    doc: docstringOf(def),
  });
}

function extractImports(root: Node): ImportRef[] {
  const imports: ImportRef[] = [];
  for (const stmt of root.namedChildren) {
    if (stmt.type === "import_statement") {
      for (const n of stmt.childrenForFieldName("name")) {
        const spec = (n.type === "aliased_import" ? n.childForFieldName("name") : n)?.text;
        if (spec) imports.push({ specifier: spec, external: true });
      }
    } else if (stmt.type === "import_from_statement") {
      const spec = stmt.childForFieldName("module_name")?.text;
      if (!spec) continue;
      const names = stmt.childrenForFieldName("name").map((n) => (n.type === "aliased_import" ? n.childForFieldName("name") : n)?.text ?? "");
      const hasWildcard = stmt.namedChildren.some((c) => c.type === "wildcard_import");
      // Relative imports start with a dot. Absolute ones may still be local; Phase 11 resolves
      // that against the repo's files, so `external` is only a syntactic guess here.
      const ref: ImportRef = { specifier: spec, external: !spec.startsWith(".") };
      const all = hasWildcard ? ["*"] : names.filter(Boolean);
      if (all.length > 0) ref.names = all;
      imports.push(ref);
    }
  }
  return imports;
}

export function extractPython(root: Node, ctx: ExtractContext): Extracted {
  const symbols: SymbolNode[] = [];
  for (const stmt of root.namedChildren) {
    const d = definitionOf(stmt);
    if (!d) continue;
    const sym = d.def.type === "class_definition" ? classSymbol(ctx, d.def, d.anchor) : functionSymbol(ctx, d.def, d.anchor);
    if (sym) symbols.push(sym);
  }
  return { symbols, imports: extractImports(root) };
}
