import { buildRepoModel, DEFAULT_MAX_FILES } from "@/lib/model/buildRepoModel";
import type { RepoModel } from "@/types";
import type { GitHubApi } from "./api";
import type { Cache } from "./cache";
import { RepoError } from "./errors";
import { parseRepoUrl, validateRef } from "./url";

/** Repos with more tree entries than this are refused (docs/architecture.md section 5). */
export const HARD_ENTRY_LIMIT = 50_000;
/** Branch-to-SHA lookups go stale; commit SHAs never do. */
export const REF_TTL_MS = 5 * 60_000;

interface RefResolution {
  owner: string;
  name: string;
  ref: string;
  sha: string;
  url: string;
  defaultBranch: string;
}

export interface LoadRepoDeps {
  api: GitHubApi;
  cache: Cache;
  maxFiles?: number;
  now?: () => Date;
}

export interface LoadRepoResult {
  repo: RepoModel;
  /** True when the RepoModel came from the cache (no tree fetch or rebuild). */
  cached: boolean;
}

export async function loadRepo(
  url: string,
  refParam: string | null | undefined,
  deps: LoadRepoDeps,
): Promise<LoadRepoResult> {
  const { api, cache } = deps;
  const maxFiles = deps.maxFiles ?? DEFAULT_MAX_FILES;
  const parsed = parseRepoUrl(url);
  const requestedRef = refParam ? validateRef(refParam) : parsed.ref;

  // GitHub names are case-insensitive, so lowercase the cache key to share entries.
  const refKey = `ref/${parsed.owner}/${parsed.name}@${requestedRef ?? "(default)"}`.toLowerCase();
  let resolved = await cache.get<RefResolution>(refKey);
  if (!resolved) {
    const repoInfo = await api.getRepo(parsed.owner, parsed.name);
    const ref = requestedRef ?? repoInfo.defaultBranch;
    const sha = await api.getCommitSha(repoInfo.owner, repoInfo.name, ref);
    resolved = { owner: repoInfo.owner, name: repoInfo.name, ref, sha, url: repoInfo.url, defaultBranch: repoInfo.defaultBranch };
    await cache.set(refKey, resolved, { ttlMs: REF_TTL_MS });
  }

  // maxFiles is part of the key: a different cap yields a different town.
  const modelKey = `model/${resolved.owner}/${resolved.name}@${resolved.sha}#max${maxFiles}`.toLowerCase();
  const hit = await cache.get<RepoModel>(modelKey);
  if (hit) return { repo: hit, cached: true };

  const { entries, truncated } = await api.getTree(resolved.owner, resolved.name, resolved.sha);
  // GitHub itself truncates trees at ~100k entries, so a truncated response is also too large.
  if (truncated || entries.length > HARD_ENTRY_LIMIT) {
    throw new RepoError(
      "TOO_LARGE",
      `This repository is too large to visualize (more than ${HARD_ENTRY_LIMIT.toLocaleString("en-US")} files).`,
    );
  }

  const repo = buildRepoModel(
    entries,
    {
      owner: resolved.owner,
      name: resolved.name,
      ref: resolved.ref,
      sha: resolved.sha,
      url: resolved.url,
      defaultBranch: resolved.defaultBranch,
      fetchedAt: (deps.now?.() ?? new Date()).toISOString(),
    },
    { maxFiles },
  );
  await cache.set(modelKey, repo);
  return { repo, cached: false };
}
