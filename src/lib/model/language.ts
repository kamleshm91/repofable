import type { Language } from "@/types";

const EXT_TO_LANGUAGE: Record<string, Language> = {
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "tsx",
  py: "python",
  pyi: "python",
};

// Base names (without extension) that usually start a program.
const ENTRY_BASENAMES = new Set(["index", "main", "app", "server", "__main__"]);

/** Extension without the dot, lowercased. Dotfiles like `.gitignore` have none. */
export function getExtension(fileName: string): string {
  const i = fileName.lastIndexOf(".");
  return i <= 0 ? "" : fileName.slice(i + 1).toLowerCase();
}

export function detectLanguage(ext: string): Language {
  return EXT_TO_LANGUAGE[ext] ?? "other";
}

/** Only code files count: `index.html` is not a program entry point. */
export function isEntryPointCandidate(fileName: string, language: Language): boolean {
  if (language === "other") return false;
  const ext = getExtension(fileName);
  const base = ext ? fileName.slice(0, -(ext.length + 1)) : fileName;
  return ENTRY_BASENAMES.has(base.toLowerCase());
}
