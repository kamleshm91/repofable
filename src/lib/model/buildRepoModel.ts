import { MAX_PARSE_BYTES, shouldIgnore } from "@/lib/github/ignore";
import type {
  FileNode,
  FolderNode,
  Language,
  ParseStatus,
  RepoModel,
  RepoStats,
} from "@/types";
import { detectLanguage, getExtension, isEntryPointCandidate } from "./language";
import type { BuildOptions, RawTreeEntry, RepoMeta } from "./types";

export const DEFAULT_MAX_FILES = 5000;

interface Candidate {
  path: string;
  name: string;
  ext: string;
  language: Language;
  bytes: number;
  sha: string;
}

interface Collapsed {
  count: number;
  bytes: number;
}

const SYMLINK_MODE = "120000";

const compareStrings = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Invariant 2: folders first, then by name case-insensitively, ties by raw string. */
function compareNodes(a: FolderNode | FileNode, b: FolderNode | FileNode): number {
  if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
  return compareStrings(a.name.toLowerCase(), b.name.toLowerCase()) || compareStrings(a.name, b.name);
}

const parentOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf("/"), 0));

function collectCandidates(entries: RawTreeEntry[]): { candidates: Candidate[]; skipped: number } {
  const candidates: Candidate[] = [];
  let skipped = 0;
  for (const e of entries) {
    if (e.type === "tree") continue; // folders are derived from file paths
    if (e.type === "commit" || e.mode === SYMLINK_MODE || e.path === "") {
      skipped++; // submodules and symlinks have no content to show
      continue;
    }
    const bytes = e.size ?? 0;
    if (shouldIgnore(e.path, bytes)) {
      skipped++;
      continue;
    }
    const name = e.path.slice(e.path.lastIndexOf("/") + 1);
    const ext = getExtension(name);
    candidates.push({ path: e.path, name, ext, language: detectLanguage(ext), bytes, sha: e.sha });
  }
  // Sorted input makes every later step independent of GitHub's response order.
  candidates.sort((a, b) => compareStrings(a.path, b.path));
  return { candidates, skipped };
}

/**
 * Largest per-folder quota `q` such that keeping the `q` biggest files of every folder,
 * plus one collection placeholder for each folder that overflowed, fits in `maxFiles`.
 */
function perFolderQuota(counts: number[], maxFiles: number): number {
  const cost = (q: number) => counts.reduce((sum, c) => sum + Math.min(c, q) + (c > q ? 1 : 0), 0);
  let lo = 0;
  let hi = Math.max(...counts);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (cost(mid) <= maxFiles) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function applyCap(candidates: Candidate[], maxFiles: number) {
  const byDir = new Map<string, Candidate[]>();
  for (const c of candidates) {
    const dir = parentOf(c.path);
    const list = byDir.get(dir);
    if (list) list.push(c);
    else byDir.set(dir, [c]);
  }
  const quota = perFolderQuota([...byDir.values()].map((l) => l.length), maxFiles);

  const kept: Candidate[] = [];
  const collapsed = new Map<string, Collapsed>();
  for (const [dir, list] of byDir) {
    if (list.length <= quota) {
      kept.push(...list);
      continue;
    }
    // Biggest files stay visible; path breaks ties so the choice is deterministic.
    const ranked = [...list].sort((a, b) => b.bytes - a.bytes || compareStrings(a.path, b.path));
    kept.push(...ranked.slice(0, quota));
    const rest = ranked.slice(quota);
    collapsed.set(dir, { count: rest.length, bytes: rest.reduce((s, c) => s + c.bytes, 0) });
  }
  return { kept, collapsed };
}

function parseStatusFor(language: Language, bytes: number): ParseStatus {
  if (language === "other") return "unsupported";
  return bytes > MAX_PARSE_BYTES ? "skipped_large" : "unparsed";
}

/** Fills `stats` bottom-up and sorts children. For a synthetic folder the stats are preset. */
function finalize(folder: FolderNode): void {
  folder.children.sort(compareNodes);
  if (folder.synthetic) return;
  let fileCount = 0;
  let totalBytes = 0;
  for (const child of folder.children) {
    if (child.kind === "file") {
      fileCount += 1;
      totalBytes += child.bytes;
    } else {
      finalize(child);
      fileCount += child.stats.fileCount;
      totalBytes += child.stats.totalBytes;
    }
  }
  folder.stats = { fileCount, totalBytes };
}

/**
 * Pure: turns a flat git tree into the RepoModel (folders and files, no symbols).
 * The same entries and meta always give byte-identical output.
 */
export function buildRepoModel(
  entries: RawTreeEntry[],
  meta: RepoMeta,
  options: BuildOptions = {},
): RepoModel {
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;
  const repoId = `github:${meta.owner}/${meta.name}@${meta.sha}`;
  const { candidates, skipped } = collectCandidates(entries);

  const overCap = candidates.length > maxFiles;
  const { kept, collapsed } = overCap
    ? applyCap(candidates, maxFiles)
    : { kept: candidates, collapsed: new Map<string, Collapsed>() };

  const root: FolderNode = {
    kind: "folder",
    id: `${repoId}:/`,
    path: "",
    name: meta.name,
    depth: 0,
    children: [],
    stats: { fileCount: 0, totalBytes: 0 },
  };
  const folders = new Map<string, FolderNode>([["", root]]);
  const ensureFolder = (path: string): FolderNode => {
    const existing = folders.get(path);
    if (existing) return existing;
    const parent = ensureFolder(parentOf(path));
    const node: FolderNode = {
      kind: "folder",
      id: `${repoId}:${path}/`,
      path,
      name: path.slice(path.lastIndexOf("/") + 1),
      depth: path.split("/").length,
      children: [],
      stats: { fileCount: 0, totalBytes: 0 },
    };
    parent.children.push(node);
    folders.set(path, node);
    return node;
  };

  for (const c of kept) {
    const file: FileNode = {
      kind: "file",
      id: `${repoId}:${c.path}`,
      path: c.path,
      name: c.name,
      ext: c.ext,
      language: c.language,
      bytes: c.bytes,
      sha: c.sha,
      parseStatus: parseStatusFor(c.language, c.bytes),
    };
    if (isEntryPointCandidate(c.name, c.language)) file.isEntryPoint = true;
    ensureFolder(parentOf(c.path)).children.push(file);
  }

  for (const [dir, info] of collapsed) {
    const parent = ensureFolder(dir);
    const path = dir ? `${dir}/__collection__` : "__collection__";
    parent.children.push({
      kind: "folder",
      id: `${repoId}:${path}/`,
      path,
      name: `+${info.count} more`,
      depth: parent.depth + 1,
      children: [],
      stats: { fileCount: info.count, totalBytes: info.bytes },
      synthetic: true,
    });
  }

  finalize(root);

  const languages: Partial<Record<Language, number>> = {};
  for (const c of candidates) languages[c.language] = (languages[c.language] ?? 0) + 1;

  const stats: RepoStats = {
    folderCount: folders.size, // includes the root, excludes synthetic collections
    fileCount: root.stats.fileCount,
    totalBytes: root.stats.totalBytes,
    languages,
    truncated: overCap,
    skippedCount: skipped,
  };

  return {
    schemaVersion: 1,
    id: repoId,
    source: {
      host: "github",
      owner: meta.owner,
      name: meta.name,
      ref: meta.ref,
      sha: meta.sha,
      url: meta.url,
      defaultBranch: meta.defaultBranch,
    },
    fetchedAt: meta.fetchedAt,
    root,
    stats,
  };
}
