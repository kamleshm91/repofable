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
