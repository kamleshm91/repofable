import type { Node } from "web-tree-sitter";
import type { ImportRef, SymbolKind, SymbolNode } from "@/types";
import type { ExtractContext, Extracted } from "./types";
import { clampDoc, clampSignature, firstLine, makeSymbol, truncate } from "./util";

/**
 * Shared extractor for JavaScript, TypeScript and TSX. The TypeScript grammars are supersets
 * of JavaScript, so one walker covers all three; node types that only exist in TypeScript
 * (interface, type alias, enum, abstract class) simply never occur in JavaScript trees.
 */

const JSX_TYPES = ["jsx_element", "jsx_self_closing_element", "jsx_fragment"];
const FUNCTION_VALUE_TYPES = new Set(["arrow_function", "function_expression", "function", "generator_function"]);
const WRAPPER_TYPES = new Set(["as_expression", "satisfies_expression", "parenthesized_expression", "non_null_expression"]);

const isCapitalized = (name: string) => /^[A-Z]/.test(name);

/** Heuristic: a capitalized function that contains JSX is a React component. */
function isComponent(name: string, fn: Node): boolean {
  return isCapitalized(name) && fn.descendantsOfType(JSX_TYPES).length > 0;
}

function unwrap(node: Node | null): Node | null {
  let n = node;
  while (n && WRAPPER_TYPES.has(n.type)) n = n.namedChild(0);
  return n;
}

// ---------------------------------------------------------------- parameters

function collapse(text: string): string {
  return truncate(text.replace(/\s+/g, " ").trim(), 60);
}

function paramName(node: Node): string | null {
  switch (node.type) {
    case "identifier":
    case "shorthand_property_identifier_pattern":
      return node.text;
    case "this":
      return null; // TypeScript's fake `this` parameter is not a real argument
    case "assignment_pattern": {
      const left = node.childForFieldName("left");
      return left ? paramName(left) : null;
    }
    case "rest_pattern":
    case "rest_parameter": {
      const inner = node.namedChild(0);
      const name = inner ? paramName(inner) : null;
      return name ? `...${name}` : null;
    }
    case "object_pattern":
    case "array_pattern":
      return collapse(node.text);
    case "required_parameter":
    case "optional_parameter": {
      const pattern = node.childForFieldName("pattern");
      return pattern ? paramName(pattern) : null;
    }
    default:
      return null; // comments, decorators, punctuation
  }
}

function paramsOf(fn: Node): string[] {
  const list = fn.childForFieldName("parameters");
  if (list) {
    return list.namedChildren.flatMap((p) => {
      const name = paramName(p);
      return name ? [name] : [];
    });
  }
  const single = fn.childForFieldName("parameter"); // `x => x`
  return single ? [single.text] : [];
}

// ------------------------------------------------------- signature and docs

/** First line of the declaration, skipping decorators that precede it. */
function signatureOf(node: Node): string {
  const start = node.children.find((c) => c.type !== "decorator" && c.type !== "comment") ?? node;
  return clampSignature(firstLine(start === node ? node.text : node.text.slice(start.startIndex - node.startIndex)));
}

function cleanBlockComment(text: string): string {
  return text
    .replace(/^\/\*+/, "")
    .replace(/\*+\/$/, "")
    .split("\n")
    .map((l) => l.replace(/^\s*\*? ?/, "").trimEnd())
    .join("\n")
    .trim();
}

/** A comment that starts its own line, not one trailing the previous statement. */
function startsOwnLine(comment: Node): boolean {
  const before = comment.previousSibling;
  return !before || before.endPosition.row !== comment.startPosition.row;
}

/** JSDoc block directly above the node, or a run of adjacent `//` comments. */
function leadingDoc(node: Node): string | undefined {
  let prev = node.previousSibling;
  if (!prev || prev.type !== "comment" || prev.endPosition.row + 1 < node.startPosition.row || !startsOwnLine(prev)) {
    return undefined;
  }
  if (prev.text.startsWith("/*")) {
    return prev.text.startsWith("/**") ? clampDoc(cleanBlockComment(prev.text)) || undefined : undefined;
  }
  const lines: string[] = [];
  let expectedRow = node.startPosition.row - 1;
  while (prev && prev.type === "comment" && prev.text.startsWith("//") && prev.endPosition.row === expectedRow && startsOwnLine(prev)) {
    lines.unshift(prev.text.replace(/^\/\/ ?/, "").trimEnd());
    expectedRow = prev.startPosition.row - 1;
    prev = prev.previousSibling;
  }
  const doc = lines.join("\n").trim();
  return doc ? clampDoc(doc) : undefined;
}

// ------------------------------------------------------------------ symbols

interface Declaration {
  /** Node whose line range, signature and leading comment describe the symbol. */
  anchor: Node;
  exported: boolean;
}

function functionSymbol(ctx: ExtractContext, name: string, fn: Node, d: Declaration, qualified = name): SymbolNode {
  const kind: SymbolKind = isComponent(name, fn) ? "component" : "function";
  return makeSymbol({
    fileId: ctx.fileId,
    qualifiedName: qualified,
    name,
    symbolKind: kind,
    range: d.anchor,
    exported: d.exported,
    params: paramsOf(fn),
    signature: signatureOf(d.anchor),
    doc: leadingDoc(d.anchor),
  });
}

function memberName(member: Node): string | null {
  const n = member.childForFieldName("name") ?? member.childForFieldName("property");
  return n ? n.text : null;
}

function isPrivateMember(member: Node): boolean {
  const name = memberName(member) ?? "";
  if (name.startsWith("#")) return true;
  return member.children.some((c) => c.type === "accessibility_modifier" && c.text !== "public");
}

function classSymbol(ctx: ExtractContext, name: string, cls: Node, d: Declaration): SymbolNode {
  const methods: SymbolNode[] = [];
  const body = cls.childForFieldName("body");
  for (const member of body?.namedChildren ?? []) {
    let fnNode: Node | null = null;
    if (member.type === "method_definition") {
      fnNode = member;
    } else if (member.type === "public_field_definition" || member.type === "field_definition") {
      const value = unwrap(member.childForFieldName("value"));
      if (value && FUNCTION_VALUE_TYPES.has(value.type)) fnNode = value;
    }
    const mName = memberName(member);
    if (!fnNode || !mName) continue;
    methods.push(
      makeSymbol({
        fileId: ctx.fileId,
        qualifiedName: `${name}.${mName}`,
        name: mName,
        symbolKind: "method",
        range: member,
        // For members, "exported" means publicly visible (not private, protected or #private).
        exported: !isPrivateMember(member),
        params: paramsOf(fnNode),
        signature: signatureOf(member),
        doc: leadingDoc(member),
      }),
    );
  }
  return makeSymbol({
    fileId: ctx.fileId,
    qualifiedName: name,
    name,
    symbolKind: "class",
    range: d.anchor,
    exported: d.exported,
    signature: signatureOf(d.anchor),
    doc: leadingDoc(d.anchor),
    children: methods,
  });
}

function variableSymbols(ctx: ExtractContext, decl: Node, d: Declaration): SymbolNode[] {
  const declarators = decl.namedChildren.filter((c) => c.type === "variable_declarator");
  const out: SymbolNode[] = [];
  for (const v of declarators) {
    const nameNode = v.childForFieldName("name");
    if (!nameNode || nameNode.type !== "identifier") continue; // destructuring declares no single symbol
    const name = nameNode.text;
    const value = unwrap(v.childForFieldName("value"));
    if (!value) continue;
    // With several declarators each one gets its own range; otherwise the whole statement.
    const own: Declaration = declarators.length > 1 ? { ...d, anchor: v } : d;

    if (FUNCTION_VALUE_TYPES.has(value.type)) {
      out.push(functionSymbol(ctx, name, value, own));
    } else if (value.type === "class") {
      out.push(classSymbol(ctx, name, value, own));
    } else if (value.type === "call_expression" && isCapitalized(name)) {
      // React.memo(() => ...) / forwardRef(function ...): the wrapped function is the component.
      const args = value.childForFieldName("arguments")?.namedChildren ?? [];
      const fn = args.map(unwrap).find((a) => a && FUNCTION_VALUE_TYPES.has(a.type));
      if (fn && isComponent(name, fn)) out.push(functionSymbol(ctx, name, fn, own));
    }
  }
  return out;
}

function topLevelSymbols(ctx: ExtractContext, stmt: Node): SymbolNode[] {
  let decl: Node | null = stmt;
  let exported = false;
  let isDefault = false;
  if (stmt.type === "export_statement") {
    exported = true;
    isDefault = stmt.children.some((c) => c.type === "default");
    decl = stmt.childForFieldName("declaration") ?? stmt.childForFieldName("value");
    if (!decl) return []; // `export { a, b }` and `export * from` declare nothing
  }
  const d: Declaration = { anchor: stmt, exported };
  const named = (n: Node, fallback: string) => n.childForFieldName("name")?.text ?? (isDefault ? "default" : fallback);

  switch (decl.type) {
    case "function_declaration":
    case "generator_function_declaration":
    case "function_expression": // anonymous `export default function () {}`
    case "arrow_function": // `export default () => ...`
    case "generator_function":
      return [functionSymbol(ctx, named(decl, "default"), decl, d)];
    case "class_declaration":
    case "abstract_class_declaration":
    case "class":
      return [classSymbol(ctx, named(decl, "default"), decl, d)];
    case "lexical_declaration":
    case "variable_declaration":
      return variableSymbols(ctx, decl, d);
    case "interface_declaration":
      return [typeLike(ctx, decl, d, "interface")];
    case "type_alias_declaration":
      return [typeLike(ctx, decl, d, "type")];
    case "enum_declaration":
      return [typeLike(ctx, decl, d, "enum")];
    default:
      return [];
  }
}

function typeLike(ctx: ExtractContext, node: Node, d: Declaration, kind: SymbolKind): SymbolNode {
  const name = node.childForFieldName("name")?.text ?? "default";
  return makeSymbol({
    fileId: ctx.fileId,
    qualifiedName: name,
    name,
    symbolKind: kind,
    range: d.anchor,
    exported: d.exported,
    signature: signatureOf(d.anchor),
    doc: leadingDoc(d.anchor),
  });
}

// ------------------------------------------------------------------ imports

/** A syntactic guess: relative paths and common aliases (`@/`, `~/`, `#`) point inside the repo. */
export function isExternalSpecifier(spec: string): boolean {
  return !(spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("@/") || spec.startsWith("~/") || spec.startsWith("#"));
}

function stringValue(node: Node | null): string | null {
  if (!node || node.type !== "string") return null;
  return node.text.slice(1, -1);
}

function importNames(statement: Node): string[] | undefined {
  const names: string[] = [];
  const visit = (n: Node) => {
    for (const c of n.namedChildren) {
      if (c.type === "import_specifier" || c.type === "export_specifier") {
        const nm = c.childForFieldName("name");
        if (nm) names.push(nm.text);
      } else if (c.type === "namespace_import" || c.type === "namespace_export") {
        names.push("*");
      } else if (c.type === "identifier" && n.type === "import_clause") {
        names.push("default");
      } else if (c.type === "import_clause" || c.type === "named_imports" || c.type === "export_clause") {
        visit(c);
      }
    }
  };
  visit(statement);
  return names.length > 0 ? names : undefined;
}

function extractImports(root: Node): ImportRef[] {
  const found: Array<{ at: number; ref: ImportRef }> = [];
  const push = (at: Node, specifier: string, names?: string[]) => {
    const ref: ImportRef = { specifier, external: isExternalSpecifier(specifier) };
    if (names) ref.names = names;
    found.push({ at: at.startIndex, ref });
  };

  for (const stmt of root.namedChildren) {
    if (stmt.type === "import_statement" || (stmt.type === "export_statement" && stmt.childForFieldName("source"))) {
      const spec = stringValue(stmt.childForFieldName("source"));
      if (spec !== null) push(stmt, spec, importNames(stmt));
    }
  }
  // CommonJS require("x") and dynamic import("x") can appear anywhere.
  for (const call of root.descendantsOfType("call_expression")) {
    const fn = call.childForFieldName("function");
    if (!fn || (fn.text !== "require" && fn.type !== "import")) continue;
    const spec = stringValue(call.childForFieldName("arguments")?.namedChild(0) ?? null);
    if (spec !== null) push(call, spec);
  }
  // Source order, so the list reads like the file.
  return found.sort((x, y) => x.at - y.at).map((f) => f.ref);
}

// -------------------------------------------------------------------- entry

export function extractEcmaScript(root: Node, ctx: ExtractContext): Extracted {
  const symbols = root.namedChildren.flatMap((stmt) => topLevelSymbols(ctx, stmt));
  return { symbols, imports: extractImports(root) };
}
