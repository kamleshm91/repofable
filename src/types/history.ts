// Mirrors docs/data-model.md section 5. Used from Phase 10.
// Records are keyed by repository-relative file path (D-024), so history does not depend on the repo model's ids.
export interface HistoryModel {
  commits: CommitSummary[];
  firstSeen: Record<string, number>;
  lastChanged: Record<string, number>;
  removedAt?: Record<string, number>;
  /** Files touched in the window only; a file missing from `firstSeen` already existed before the window. */
  fileStats: Record<string, FileGitStats>;
  truncated: boolean;
}

export interface CommitSummary {
  sha: string;
  date: string;
  author: string;
  message: string;
  added: string[];
  modified: string[];
  removed: string[];
}

export interface FileGitStats {
  firstCommitIndex: number;
  lastCommitIndex: number;
  commitCount: number;
  authorCount: number;
}
