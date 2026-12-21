import type { BranchesResponse } from "@/types";
import type { GitHubApi } from "./api";
import type { Cache } from "./cache";
import { RepoError } from "./errors";
import { parseRepoUrl } from "./url";

/** Enough for a dropdown; repositories with more are cut and flagged. */
export const MAX_BRANCHES = 200;
const BRANCH_TTL_MS = 5 * 60 * 1000;

/** Default branch first, then the others alphabetically (case-insensitive, ties by exact name) so the list is stable. */
export function orderBranches(names: readonly string[], defaultBranch: string): string[] {
  const rest = [...new Set(names)].filter((n) => n !== defaultBranch).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()) || (a < b ? -1 : 1));
  return [defaultBranch, ...rest];
}

export async function loadBranches(url: string, deps: { api: GitHubApi; cache: Cache }): Promise<BranchesResponse> {
  const { api, cache } = deps;
  const parsed = parseRepoUrl(url);
  const key = `branches/${parsed.owner}/${parsed.name}`.toLowerCase();
  const hit = await cache.get<BranchesResponse>(key);
  if (hit) return hit;
  if (!api.listBranches) throw new RepoError("INTERNAL", "Listing branches is not supported by this GitHub adapter.");

  const repo = await api.getRepo(parsed.owner, parsed.name);
  const { names, truncated } = await api.listBranches(repo.owner, repo.name, MAX_BRANCHES);
  const result: BranchesResponse = { defaultBranch: repo.defaultBranch, branches: orderBranches(names, repo.defaultBranch), truncated };
  await cache.set(key, result, { ttlMs: BRANCH_TTL_MS });
  return result;
}
