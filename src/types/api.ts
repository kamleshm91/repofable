// API contract from docs/architecture.md section 3.
import type { Language, RepoModel } from "./repo";

export type RepoErrorCode =
  | "INVALID_URL"
  | "INVALID_PARAM"
  | "NOT_FOUND"
  | "PRIVATE_OR_MISSING"
  | "RATE_LIMITED"
  | "TOO_LARGE"
  | "BINARY_FILE"
  | "UPSTREAM_ERROR"
  | "INTERNAL";

export interface ApiErrorBody {
  error: { code: RepoErrorCode; message: string; retryAfterSeconds?: number };
}

export interface RepoResponse {
  repo: RepoModel;
}

export interface FileResponse {
  path: string;
  language: Language;
  content: string;
  truncated: boolean;
}

export interface BranchesResponse {
  defaultBranch: string;
  /** The default branch first, then the rest in alphabetical order. */
  branches: string[];
  /** True when the repository has more branches than were listed. */
  truncated: boolean;
}

/** What a deep scan found for one file. Imports are already resolved to repository paths where possible. */
export interface ScanFile {
  loc: number;
  symbolCount: number;
  imports: import("./symbols").ImportRef[];
}

export interface ScanResponse {
  /** The commit that was scanned, so a result is never applied to a different commit's model. */
  sha: string;
  files: Record<string, ScanFile>;
  scannedFiles: number;
  /** Files that were supported but not parsed (too large, unreadable, or in a collection). */
  skippedFiles: number;
}
