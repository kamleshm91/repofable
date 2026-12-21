// Mirrors docs/data-model.md section 2. Change both together and log it in docs/decisions.md.
import type { HistoryModel, FileGitStats } from "./history";
import type { ImportRef, SymbolNode } from "./symbols";

export type Language = "javascript" | "typescript" | "tsx" | "python" | "other";

export interface RepoModel {
  schemaVersion: 1;
  id: string;
  source: {
    host: "github";
    owner: string;
    name: string;
    ref: string;
    sha: string;
    url: string;
    defaultBranch: string;
  };
  fetchedAt: string;
  root: FolderNode;
  stats: RepoStats;
  history?: HistoryModel;
  /** Present once a deep scan has been applied (D-025). */
  deepScan?: { scannedFiles: number; resolvedImports: number };
}

export interface RepoStats {
  folderCount: number;
  fileCount: number;
  totalBytes: number;
  languages: Partial<Record<Language, number>>;
  truncated: boolean;
  skippedCount: number;
}

export interface FolderNode {
  kind: "folder";
  id: string;
  path: string;
  name: string;
  depth: number;
  children: Array<FolderNode | FileNode>;
  stats: { fileCount: number; totalBytes: number };
  synthetic?: boolean;
}

export type ParseStatus =
  | "unparsed"
  | "parsed"
  | "unsupported"
  | "failed"
  | "skipped_large";

export interface FileNode {
  kind: "file";
  id: string;
  path: string;
  name: string;
  ext: string;
  language: Language;
  bytes: number;
  sha: string;
  loc?: number;
  parseStatus: ParseStatus;
  symbolCount?: number;
  symbols?: SymbolNode[];
  imports?: ImportRef[];
  isEntryPoint?: boolean;
  git?: FileGitStats;
}
