import { Octokit } from "@octokit/rest";
import type { RawTreeEntry } from "@/lib/model/types";
import { RepoError } from "./errors";

export interface RawCommitFile {
  path: string;
  status: "added" | "modified" | "removed" | "renamed" | "copied" | "changed" | "unchanged";
  previousPath?: string;
}

export interface RawCommit {
  sha: string;
  date: string;
  author: string;
  /** First line only. */
  message: string;
}

/** The only GitHub operations the app needs. Tests implement this with fakes. */
export interface GitHubApi {
  getRepo(owner: string, name: string): Promise<{ owner: string; name: string; defaultBranch: string; url: string }>;
  /** Resolves a branch, tag or commit ref to a full commit SHA. */
  getCommitSha(owner: string, name: string, ref: string): Promise<string>;
  getTree(owner: string, name: string, sha: string): Promise<{ entries: RawTreeEntry[]; truncated: boolean }>;
  getFileText(owner: string, name: string, sha: string, path: string): Promise<string>;
  /** Newest-first commits reachable from `sha`, at most `limit`, without file lists. */
  listCommits?(owner: string, name: string, sha: string, limit: number): Promise<{ commits: RawCommit[]; truncated: boolean }>;
  /** Files one commit touched (GitHub reports at most 300). */
  getCommitFiles?(owner: string, name: string, sha: string): Promise<RawCommitFile[]>;
  /** The commit's source as a gzipped tar stream (GitHub's tarball). For the optional deep scan. */
  getTarball?(owner: string, name: string, sha: string): Promise<AsyncIterable<Uint8Array>>;
  /** Branch names, at most `limit`. Optional so existing fakes keep working. */
  listBranches?(owner: string, name: string, limit: number): Promise<{ names: string[]; truncated: boolean }>;
}

interface HttpErrorLike {
  status?: number;
  message?: string;
  response?: { headers?: Record<string, string | number | undefined>; data?: unknown };
}

const header = (e: HttpErrorLike, name: string) => {
  const v = e.response?.headers?.[name];
  return v === undefined ? undefined : String(v);
};

/**
 * GitHub reports rate limiting as 429, or as 403 with an exhausted quota header,
 * a Retry-After header, or a rate-limit message (secondary limits).
 */
export function isRateLimited(e: HttpErrorLike): boolean {
  if (e.status === 429) return true;
  if (e.status !== 403) return false;
  return (
    header(e, "x-ratelimit-remaining") === "0" ||
    header(e, "retry-after") !== undefined ||
    /rate limit|abuse/i.test(e.message ?? "")
  );
}

function retryAfterSeconds(e: HttpErrorLike, nowMs: number): number | undefined {
  const retryAfter = Number(header(e, "retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.ceil(retryAfter);
  const reset = Number(header(e, "x-ratelimit-reset"));
  if (Number.isFinite(reset) && reset > 0) return Math.max(1, Math.ceil(reset - nowMs / 1000));
  return undefined;
}

/** Turns any thrown value into a RepoError. `missing` says what a 404 means for this call. */
export function mapGitHubError(
  e: unknown,
  missing: { code: "PRIVATE_OR_MISSING" | "NOT_FOUND"; message: string },
  nowMs: number = Date.now(),
): RepoError {
  if (e instanceof RepoError) return e;
  const err = (e ?? {}) as HttpErrorLike;

  if (isRateLimited(err)) {
    const secs = retryAfterSeconds(err, nowMs);
    return new RepoError(
      "RATE_LIMITED",
      "GitHub's rate limit was reached. Please try again in a little while.",
      { retryAfterSeconds: secs },
    );
  }
  if (err.status === 404) return new RepoError(missing.code, missing.message);
  // 409 is "repository is empty"; 422 is "no commit found for ref".
  if (err.status === 409 || err.status === 422) {
    return new RepoError("NOT_FOUND", "That branch or commit was not found, or the repository is empty.");
  }
  if (err.status === 401) {
    return new RepoError("UPSTREAM_ERROR", "The server's GitHub token was rejected. The site owner needs to fix it.");
  }
  return new RepoError("UPSTREAM_ERROR", "GitHub could not be reached or returned an unexpected error.");
}

const REQUEST_TIMEOUT_MS = 20_000;
const TARBALL_TIMEOUT_MS = 120_000;

export function createOctokitApi(opts: { token?: string } = {}): GitHubApi {
  const octokit = new Octokit({
    auth: opts.token || undefined,
    userAgent: "repofable",
    request: {
      // Without a timeout a stalled connection would hang the route handler.
      fetch: (url: string | URL | Request, init?: RequestInit) =>
        fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
    },
  });

  return {
    async getRepo(owner, name) {
      try {
        const { data } = await octokit.repos.get({ owner, repo: name });
        return { owner: data.owner.login, name: data.name, defaultBranch: data.default_branch, url: data.html_url };
      } catch (e) {
        throw mapGitHubError(e, {
          code: "PRIVATE_OR_MISSING",
          message: "Repository not found. It may not exist, or it may be private (only public repositories are supported).",
        });
      }
    },

    async getCommitSha(owner, name, ref) {
      try {
        const { data } = await octokit.repos.getCommit({ owner, repo: name, ref, per_page: 1 });
        return data.sha;
      } catch (e) {
        throw mapGitHubError(e, { code: "NOT_FOUND", message: `Branch, tag or commit "${ref}" was not found.` });
      }
    },

    async getTree(owner, name, sha) {
      try {
        const { data } = await octokit.git.getTree({ owner, repo: name, tree_sha: sha, recursive: "true" });
        const entries: RawTreeEntry[] = data.tree.flatMap((t) =>
          t.path && t.sha && (t.type === "blob" || t.type === "tree" || t.type === "commit")
            ? [{ path: t.path, type: t.type, mode: t.mode, size: t.size, sha: t.sha }]
            : [],
        );
        return { entries, truncated: Boolean(data.truncated) };
      } catch (e) {
        throw mapGitHubError(e, { code: "NOT_FOUND", message: "The repository contents could not be found." });
      }
    },

    async listBranches(owner, name, limit) {
      try {
        const names: string[] = [];
        let truncated = false;
        for await (const page of octokit.paginate.iterator(octokit.repos.listBranches, { owner, repo: name, per_page: 100 })) {
          for (const b of page.data) names.push(b.name);
          if (names.length >= limit) {
            truncated = true;
            break;
          }
        }
        return { names: names.slice(0, limit), truncated };
      } catch (e) {
        throw mapGitHubError(e, { code: "PRIVATE_OR_MISSING", message: "Repository not found. It may not exist, or it may be private." });
      }
    },

    async listCommits(owner, name, sha, limit) {
      try {
        const commits: RawCommit[] = [];
        let truncated = false;
        for await (const page of octokit.paginate.iterator(octokit.repos.listCommits, { owner, repo: name, sha, per_page: 100 })) {
          for (const c of page.data) {
            commits.push({
              sha: c.sha,
              date: c.commit.author?.date ?? c.commit.committer?.date ?? "",
              author: c.commit.author?.name ?? c.author?.login ?? "unknown",
              message: c.commit.message.split("\n")[0].slice(0, 200),
            });
          }
          if (commits.length > limit) {
            truncated = true;
            break;
          }
        }
        return { commits: commits.slice(0, limit), truncated };
      } catch (e) {
        throw mapGitHubError(e, { code: "NOT_FOUND", message: "The commit history could not be found." });
      }
    },

    async getCommitFiles(owner, name, sha) {
      try {
        const { data } = await octokit.repos.getCommit({ owner, repo: name, ref: sha });
        return (data.files ?? []).map((f) => ({ path: f.filename, status: f.status as RawCommitFile["status"], previousPath: f.previous_filename }));
      } catch (e) {
        throw mapGitHubError(e, { code: "NOT_FOUND", message: "A commit in the history could not be found." });
      }
    },

    async getTarball(owner, name, sha) {
      try {
        const res = await fetch(`https://api.github.com/repos/${owner}/${name}/tarball/${sha}`, {
          headers: { "User-Agent": "repofable", Accept: "application/vnd.github+json", ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
          redirect: "follow",
          signal: AbortSignal.timeout(TARBALL_TIMEOUT_MS),
        });
        if (!res.ok || !res.body) throw Object.assign(new Error("tarball"), { status: res.status, response: { headers: Object.fromEntries(res.headers) } });
        return res.body as unknown as AsyncIterable<Uint8Array>;
      } catch (e) {
        throw mapGitHubError(e, { code: "NOT_FOUND", message: "The repository's source archive could not be found." });
      }
    },

    async getFileText(owner, name, sha, path) {
      try {
        const res = await octokit.request("GET /repos/{owner}/{repo}/contents/{path}", {
          owner,
          repo: name,
          path,
          ref: sha,
          headers: { accept: "application/vnd.github.raw+json" },
        });
        // With the raw media type the body is the file text itself, not the JSON envelope.
        const data: unknown = res.data;
        if (typeof data !== "string") {
          throw new RepoError("NOT_FOUND", "That path is a folder or not a regular file.");
        }
        return data;
      } catch (e) {
        const err = (e ?? {}) as HttpErrorLike;
        if (!isRateLimited(err) && err.status === 403) {
          // The contents API refuses files over 1 MB.
          throw new RepoError("TOO_LARGE", "This file is too large to display.");
        }
        throw mapGitHubError(e, { code: "NOT_FOUND", message: "File not found at this commit." });
      }
    },
  };
}
