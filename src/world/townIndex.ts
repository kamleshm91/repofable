import type { FileNode, FolderNode, Language, LayoutModel, LotLayout, RepoModel } from "@/types";

export interface TownEntry {
  id: string;
  kind: "file" | "collection";
  name: string;
  path: string;
  bytes: number;
  language: Language | null;
  ext: string;
  /** Number of files a collection stands in for. */
  fileCount?: number;
  isEntryPoint: boolean;
  lot: LotLayout;
}

/** Joins each lot to the real file (or collection) it represents, so hover can show real data. */
export function buildTownIndex(repo: RepoModel, layout: LayoutModel): Map<string, TownEntry> {
  const nodes = new Map<string, FileNode | FolderNode>();
  const walk = (folder: FolderNode) => {
    for (const child of folder.children) {
      if (child.kind === "folder") {
        if (child.synthetic) nodes.set(child.id, child);
        else walk(child);
      } else {
        nodes.set(child.id, child);
      }
    }
  };
  walk(repo.root);

  const entryId = layout.landmarks.find((l) => l.kind === "town_hall")?.refId;
  const index = new Map<string, TownEntry>();
  for (const lot of layout.lots) {
    const node = nodes.get(lot.fileId);
    if (!node) continue;
    if (node.kind === "file") {
      index.set(lot.fileId, {
        id: lot.fileId,
        kind: "file",
        name: node.name,
        path: node.path,
        bytes: node.bytes,
        language: node.language,
        ext: node.ext,
        isEntryPoint: lot.fileId === entryId,
        lot,
      });
    } else {
      index.set(lot.fileId, {
        id: lot.fileId,
        kind: "collection",
        name: node.name,
        path: node.path,
        bytes: node.stats.totalBytes,
        language: null,
        ext: "",
        fileCount: node.stats.fileCount,
        isEntryPoint: false,
        lot,
      });
    }
  }
  return index;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

const LANGUAGE_NAMES: Record<Language, string> = {
  javascript: "JavaScript",
  typescript: "TypeScript",
  tsx: "TypeScript (TSX)",
  python: "Python",
  other: "Other",
};

const EXTENSION_NAMES: Record<string, string> = {
  md: "Markdown",
  mdx: "MDX",
  json: "JSON",
  yml: "YAML",
  yaml: "YAML",
  toml: "TOML",
  css: "CSS",
  scss: "SCSS",
  html: "HTML",
  txt: "Text",
  sh: "Shell",
  go: "Go",
  rs: "Rust",
  java: "Java",
  c: "C",
  h: "C header",
  cpp: "C++",
  rb: "Ruby",
  php: "PHP",
};

export function languageLabel(language: Language, ext: string): string {
  if (language !== "other") return LANGUAGE_NAMES[language];
  return EXTENSION_NAMES[ext] ?? (ext ? `.${ext} file` : "Other");
}

export interface TooltipContent {
  title: string;
  subtitle?: string;
  lines: string[];
}

export function describeEntry(entry: TownEntry): TooltipContent {
  if (entry.kind === "collection") {
    const count = entry.fileCount ?? 0;
    return {
      title: entry.name,
      subtitle: "Collapsed files",
      lines: [`${count.toLocaleString("en-US")} ${count === 1 ? "file" : "files"} · ${formatBytes(entry.bytes)} in total`, "Grouped to keep the town readable"],
    };
  }
  const lines = [`${languageLabel(entry.language ?? "other", entry.ext)} · ${formatBytes(entry.bytes)}`];
  if (entry.isEntryPoint) lines.push("Town hall (entry point)");
  return { title: entry.name, subtitle: entry.path !== entry.name ? entry.path : undefined, lines };
}
