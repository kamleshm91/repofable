import { Language, Parser } from "web-tree-sitter";
import type { Language as FileLanguage } from "@/types";

export type ParserLanguage = Exclude<FileLanguage, "other">;

/** Grammar file per language. JavaScript's grammar also covers JSX. */
const GRAMMAR_FILE: Record<ParserLanguage, string> = {
  javascript: "tree-sitter-javascript.wasm",
  typescript: "tree-sitter-typescript.wasm",
  tsx: "tree-sitter-tsx.wasm",
  python: "tree-sitter-python.wasm",
};

export interface InitOptions {
  /** URL (browser) or directory path (Node) that serves the .wasm files. Defaults to `/wasm`. */
  wasmBase?: string;
}

let wasmBase = "/wasm";
let ready: Promise<void> | null = null;
const parsers = new Map<ParserLanguage, Promise<Parser>>();

/** Loads the tree-sitter runtime once. Concurrent callers share the same promise. */
export function initParser(options: InitOptions = {}): Promise<void> {
  if (ready) return ready;
  wasmBase = (options.wasmBase ?? wasmBase).replace(/\/+$/, "");
  ready = Parser.init({ locateFile: (name: string) => `${wasmBase}/${name}` }).catch((e: unknown) => {
    ready = null; // let a later call retry, e.g. after a network blip
    throw e;
  });
  return ready;
}

/** One parser per language, created lazily and reused: grammar loading is the slow part. */
export function getParser(language: ParserLanguage): Promise<Parser> {
  let p = parsers.get(language);
  if (!p) {
    p = (async () => {
      await initParser();
      const parser = new Parser();
      parser.setLanguage(await Language.load(`${wasmBase}/${GRAMMAR_FILE[language]}`));
      return parser;
    })();
    p.catch(() => parsers.delete(language));
    parsers.set(language, p);
  }
  return p;
}
