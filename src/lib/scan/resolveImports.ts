import type { ImportRef } from "@/types";

const JS_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts", ".json"];

function dirOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i === -1 ? "" : path.slice(0, i);
}

/** Joins and normalizes `a/b` + `../c`; null when the path climbs out of the repository. */
function join(base: string, rel: string): string | null {
  const out = base === "" ? [] : base.split("/");
  for (const part of rel.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (out.length === 0) return null;
      out.pop();
    } else out.push(part);
  }
  return out.join("/");
}

function resolveJs(from: string, spec: string, files: ReadonlySet<string>): string | undefined {
  let target: string | null;
  if (spec.startsWith(".")) target = join(dirOf(from), spec);
  else if (spec.startsWith("/")) target = join("", spec);
  else if (spec.startsWith("@/") || spec.startsWith("~/")) {
    // The usual tsconfig alias: `@/x` means `src/x` (or the repo root when there is no src).
    const rest = spec.slice(2);
    target = files.size > 0 && [...files].some((f) => f.startsWith("src/")) ? join("src", rest) : join("", rest);
  } else return undefined;
  if (target === null) return undefined;
  const candidates = [target];
  // TypeScript ESM writes `./x.js` for a file that is really `x.ts`.
  const stripped = target.replace(/\.(m|c)?jsx?$/, "");
  if (stripped !== target) candidates.push(...JS_EXTS.map((e) => stripped + e));
  candidates.push(...JS_EXTS.map((e) => target + e), ...JS_EXTS.map((e) => `${target}/index${e}`));
  return candidates.find((c) => files.has(c));
}

function resolvePython(from: string, spec: string, files: ReadonlySet<string>): string | undefined {
  const dots = /^\.*/.exec(spec)![0].length;
  const rest = spec.slice(dots).replace(/\./g, "/");
  const tryModule = (base: string | null): string | undefined => {
    if (base === null) return undefined;
    const joined = rest === "" ? base : join(base, rest);
    if (joined === null) return undefined;
    return [`${joined}.py`, `${joined}/__init__.py`].find((c) => files.has(c));
  };
  if (dots > 0) {
    // One dot is the importer's own package; each extra dot goes one level up.
    let base: string | null = dirOf(from);
    for (let i = 1; i < dots; i++) base = base === null || base === "" ? null : dirOf(base);
    return tryModule(base);
  }
  // Absolute: try the repo root, then `src/`, the two usual source roots.
  return tryModule("") ?? tryModule("src");
}

/** Resolves each import to a repository file where it can; unresolved absolute imports stay external. */
export function resolveImports(from: string, imports: readonly ImportRef[], files: ReadonlySet<string>): ImportRef[] {
  const python = from.endsWith(".py");
  return imports.map((imp) => {
    const resolved = python ? resolvePython(from, imp.specifier, files) : resolveJs(from, imp.specifier, files);
    if (resolved === undefined || resolved === from) return { ...imp, external: imp.external && !resolved };
    return { ...imp, resolvedPath: resolved, external: false };
  });
}
