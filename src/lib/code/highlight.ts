import type { Language } from "@/types";
import { splitLines } from "./inspect";

export interface Token {
  text: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
}

/** Above these sizes highlighting would freeze the tab, so the code is shown as plain text. */
export const MAX_HIGHLIGHT_CHARS = 200_000;
export const MAX_HIGHLIGHT_LINES = 4_000;

type Loader = () => Promise<unknown>;

// Only the grammars we may need, each loaded on demand so the first paint stays light.
const GRAMMARS: Record<string, Loader> = {
  javascript: () => import("shiki/langs/javascript.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
  toml: () => import("shiki/langs/toml.mjs"),
  shellscript: () => import("shiki/langs/shellscript.mjs"),
};

const EXTENSION_GRAMMAR: Record<string, string> = {
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "jsx", ts: "typescript", mts: "typescript", cts: "typescript", tsx: "tsx",
  py: "python", pyi: "python", json: "json", css: "css", html: "html", htm: "html", md: "markdown", mdx: "markdown",
  yml: "yaml", yaml: "yaml", toml: "toml", sh: "shellscript", bash: "shellscript",
};

/** Which grammar to use, or null for plain text. */
export function grammarFor(language: Language, ext: string): string | null {
  if (language !== "other") return language;
  return EXTENSION_GRAMMAR[ext.toLowerCase()] ?? null;
}

export function plainLines(text: string): Token[][] {
  return splitLines(text).map((line) => [{ text: line }]);
}

type Highlighter = {
  loadLanguage: (...langs: unknown[]) => Promise<void>;
  getLoadedLanguages: () => string[];
  codeToTokensBase: (code: string, options: { lang: string; theme: string }) => Array<Array<{ content: string; color?: string; fontStyle?: number }>>;
};

let highlighter: Promise<Highlighter> | null = null;

function getHighlighter(): Promise<Highlighter> {
  if (!highlighter) {
    highlighter = (async () => {
      const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([import("shiki/core"), import("shiki/engine/javascript")]);
      return (await createHighlighterCore({
        themes: [import("shiki/themes/github-light.mjs")],
        langs: [],
        // The JavaScript engine needs no WebAssembly download, and handles the grammars above.
        engine: createJavaScriptRegexEngine(),
      })) as unknown as Highlighter;
    })();
    highlighter.catch(() => {
      highlighter = null;
    });
  }
  return highlighter;
}

const FONT_ITALIC = 1;
const FONT_BOLD = 2;

/**
 * Highlights code into plain data (text and color per token). Callers render the tokens as React
 * text, so file content never reaches the DOM as HTML. Falls back to plain lines for unknown
 * languages, big files, and any highlighter failure: reading the code must never break.
 */
export async function highlightLines(text: string, grammar: string | null): Promise<Token[][]> {
  if (!grammar || !GRAMMARS[grammar] || text.length > MAX_HIGHLIGHT_CHARS) return plainLines(text);
  const lines = splitLines(text);
  if (lines.length > MAX_HIGHLIGHT_LINES) return plainLines(text);
  try {
    const h = await getHighlighter();
    if (!h.getLoadedLanguages().includes(grammar)) await h.loadLanguage(GRAMMARS[grammar]());
    const rows = h.codeToTokensBase(lines.join("\n"), { lang: grammar, theme: "github-light" });
    // One row per input line keeps line numbers and symbol ranges exact.
    if (rows.length !== lines.length) return plainLines(text);
    return rows.map((row) =>
      row.map((t) => ({ text: t.content, color: t.color, bold: ((t.fontStyle ?? 0) & FONT_BOLD) !== 0 || undefined, italic: ((t.fontStyle ?? 0) & FONT_ITALIC) !== 0 || undefined })),
    );
  } catch {
    return plainLines(text);
  }
}
