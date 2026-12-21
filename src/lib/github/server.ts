import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { DEFAULT_MAX_FILES } from "@/lib/model/buildRepoModel";
import { createOctokitApi, type GitHubApi } from "./api";
import { FsCache, type Cache } from "./cache";

interface ServerContext {
  api: GitHubApi;
  cache: Cache;
  maxFiles: number;
}

let ctx: ServerContext | undefined;

function positiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/** Serverless hosts only allow writes under the temp dir, so the default moves there (and lasts as long as the instance). */
function cacheDir(): string {
  if (process.env.CACHE_DIR) return resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.CACHE_DIR);
  return process.env.VERCEL ? resolve(tmpdir(), "repofable-cache") : resolve(/*turbopackIgnore: true*/ process.cwd(), ".cache");
}

/** Server-only: reads GITHUB_TOKEN, which must never reach the client bundle. */
export function getServerContext(): ServerContext {
  // The cache dir is runtime config, so the turbopackIgnore comment stops Turbopack tracing the project for it.
  ctx ??= {
    api: createOctokitApi({ token: process.env.GITHUB_TOKEN }),
    cache: new FsCache(cacheDir()),
    maxFiles: positiveInt(process.env.MAX_FILES, DEFAULT_MAX_FILES),
  };
  return ctx;
}
