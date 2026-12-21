import type { CommitSummary, FileGitStats, HistoryModel } from "@/types";
import type { RawCommit, RawCommitFile } from "@/lib/github/api";

export interface CommitWithFiles extends RawCommit {
  files: RawCommitFile[];
}

/** Largest window a request may ask for (docs/phases.md: replay of 500 commits). */
export const MAX_COMMITS = 500;
export const DEFAULT_COMMITS = 100;

/**
 * Turns commits (oldest first) into the history model. A rename counts as the old path removed and the
 * new path added, but the new path keeps the old path's first-seen index, so a moved house does not
 * look newly built. Files never added inside the window have no `firstSeen`: they were there before it.
 */
export function deriveHistory(commits: readonly CommitWithFiles[], truncated: boolean): HistoryModel {
  const firstSeen: Record<string, number> = {};
  const lastChanged: Record<string, number> = {};
  const removedAt: Record<string, number> = {};
  const touches = new Map<string, { count: number; authors: Set<string>; first: number; last: number }>();
  const summaries: CommitSummary[] = [];

  const touch = (path: string, index: number, author: string) => {
    const t = touches.get(path) ?? { count: 0, authors: new Set<string>(), first: index, last: index };
    t.count++;
    t.authors.add(author);
    t.last = index;
    touches.set(path, t);
  };

  commits.forEach((commit, index) => {
    const added: string[] = [];
    const modified: string[] = [];
    const removed: string[] = [];
    for (const f of commit.files) {
      if (f.status === "removed") {
        removed.push(f.path);
        removedAt[f.path] = index;
      } else if (f.status === "added" || f.status === "copied") {
        added.push(f.path);
        firstSeen[f.path] = index;
        delete removedAt[f.path];
        lastChanged[f.path] = index;
        touch(f.path, index, commit.author);
      } else if (f.status === "renamed" && f.previousPath) {
        removed.push(f.previousPath);
        added.push(f.path);
        removedAt[f.previousPath] = index;
        if (firstSeen[f.previousPath] !== undefined) firstSeen[f.path] = firstSeen[f.previousPath];
        delete removedAt[f.path];
        lastChanged[f.path] = index;
        touch(f.path, index, commit.author);
      } else if (f.status === "renamed" || f.status === "modified" || f.status === "changed") {
        modified.push(f.path);
        lastChanged[f.path] = index;
        touch(f.path, index, commit.author);
      }
    }
    summaries.push({ sha: commit.sha, date: commit.date, author: commit.author, message: commit.message, added, modified, removed });
  });

  const fileStats: Record<string, FileGitStats> = {};
  for (const [path, t] of touches) {
    fileStats[path] = { firstCommitIndex: firstSeen[path] ?? t.first, lastCommitIndex: t.last, commitCount: t.count, authorCount: t.authors.size };
  }
  return { commits: summaries, firstSeen, lastChanged, removedAt, fileStats, truncated };
}
