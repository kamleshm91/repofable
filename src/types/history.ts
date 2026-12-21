// Mirrors docs/data-model.md section 5. Used from Phase 10.
export interface HistoryModel {
  commits: CommitSummary[];
  firstSeen: Record<string, number>;
  lastChanged: Record<string, number>;
  removedAt?: Record<string, number>;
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
