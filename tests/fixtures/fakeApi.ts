import type { GitHubApi } from "@/lib/github/api";
import type { RawTreeEntry } from "@/lib/model/types";

export const SHA = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";

/** Counts calls so tests can assert what hit the "network". */
export function fakeApi(opts: {
  entries: RawTreeEntry[];
  truncated?: boolean;
  files?: Record<string, string>;
}): GitHubApi & { calls: Record<string, number> } {
  const calls: Record<string, number> = { getRepo: 0, getCommitSha: 0, getTree: 0, getFileText: 0 };
  return {
    calls,
    async getRepo(owner, name) {
      calls.getRepo++;
      return { owner: owner === "acme" ? "Acme" : owner, name, defaultBranch: "main", url: `https://github.com/${owner}/${name}` };
    },
    async getCommitSha() {
      calls.getCommitSha++;
      return SHA;
    },
    async getTree() {
      calls.getTree++;
      return { entries: opts.entries, truncated: opts.truncated ?? false };
    },
    async getFileText(_o, _n, _s, path) {
      calls.getFileText++;
      const f = opts.files?.[path];
      if (f === undefined) throw new Error("fake: missing file");
      return f;
    },
  };
}
