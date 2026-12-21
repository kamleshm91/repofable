import type { HistoryModel } from "@/types";
import type { GitHubApi } from "@/lib/github/api";
import type { Cache } from "@/lib/github/cache";
import { RepoError } from "@/lib/github/errors";
import { REF_TTL_MS } from "@/lib/github/loadRepo";
import { parseRepoUrl, validateRef } from "@/lib/github/url";
import { DEFAULT_COMMITS, MAX_COMMITS, deriveHistory, type CommitWithFiles } from "./derive";

/** Commit-file requests in flight at once: fast enough, polite to GitHub's secondary limits. */
const CONCURRENCY = 6;

export function parseLimit(raw: string | null | undefined): number {
  if (raw === null || raw === undefined || raw === "") return DEFAULT_COMMITS;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > MAX_COMMITS) throw new RepoError("INVALID_PARAM", `limit must be a whole number from 1 to ${MAX_COMMITS}.`);
  return n;
}

async function mapPool<T, R>(items: readonly T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return out;
}

export async function loadHistory(
  url: string,
  refParam: string | null | undefined,
  limit: number,
  deps: { api: GitHubApi; cache: Cache },
): Promise<{ history: HistoryModel; cached: boolean }> {
  const { api, cache } = deps;
  if (!api.listCommits || !api.getCommitFiles) throw new RepoError("INTERNAL", "Commit history is not supported by this GitHub adapter.");
  const parsed = parseRepoUrl(url);
  const requestedRef = refParam ? validateRef(refParam) : parsed.ref;

  const refKey = `hist-ref/${parsed.owner}/${parsed.name}@${requestedRef ?? "(default)"}`.toLowerCase();
  let resolved = await cache.get<{ owner: string; name: string; sha: string }>(refKey);
  if (!resolved) {
    const info = await api.getRepo(parsed.owner, parsed.name);
    const sha = await api.getCommitSha(info.owner, info.name, requestedRef ?? info.defaultBranch);
    resolved = { owner: info.owner, name: info.name, sha };
    await cache.set(refKey, resolved, { ttlMs: REF_TTL_MS });
  }

  const key = `history/${resolved.owner}/${resolved.name}@${resolved.sha}#n${limit}`.toLowerCase();
  const hit = await cache.get<HistoryModel>(key);
  if (hit) return { history: hit, cached: true };

  const { commits, truncated } = await api.listCommits(resolved.owner, resolved.name, resolved.sha, limit);
  const withFiles: CommitWithFiles[] = await mapPool(commits, CONCURRENCY, async (c) => ({ ...c, files: await api.getCommitFiles!(resolved.owner, resolved.name, c.sha) }));
  // GitHub lists newest first; the model is oldest first.
  const history = deriveHistory(withFiles.reverse(), truncated);
  await cache.set(key, history, { ttlMs: 24 * 60 * 60_000 });
  return { history, cached: false };
}
