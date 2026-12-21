import type { ScanResponse } from "@/types";
import type { GitHubApi } from "@/lib/github/api";
import type { Cache } from "@/lib/github/cache";
import { RepoError } from "@/lib/github/errors";
import { loadRepo } from "@/lib/github/loadRepo";
import { join } from "node:path";
import { initParser } from "@/lib/parser";
import { deepScan } from "./deepScan";

const inFlight = new Map<string, Promise<ScanResponse>>();
let parserReady: Promise<void> | null = null;

/** Scans the repo at a ref. Concurrent requests for the same commit share one scan, and the result is cached by commit. */
export async function loadScan(
  url: string,
  ref: string | null | undefined,
  deps: { api: GitHubApi; cache: Cache; maxFiles?: number; wasmDir?: string },
): Promise<{ scan: ScanResponse; cached: boolean }> {
  const { api, cache } = deps;
  if (!api.getTarball) throw new RepoError("INTERNAL", "Deep scan is not supported by this GitHub adapter.");
  const { repo } = await loadRepo(url, ref, { api, cache, maxFiles: deps.maxFiles });
  const { owner, name, sha } = repo.source;
  const key = `scan/${owner}/${name}@${sha}#max${deps.maxFiles ?? "default"}`.toLowerCase();
  const hit = await cache.get<ScanResponse>(key);
  if (hit) return { scan: hit, cached: true };

  let pending = inFlight.get(key);
  if (!pending) {
    pending = (async () => {
      parserReady ??= initParser({ wasmBase: deps.wasmDir ?? join(/*turbopackIgnore: true*/ process.cwd(), "public/wasm") });
      await parserReady;
      const tarball = await api.getTarball!(owner, name, sha);
      const out = await deepScan(tarball, repo.root);
      const scan: ScanResponse = { sha, ...out };
      await cache.set(key, scan, { ttlMs: 7 * 24 * 60 * 60_000 });
      return scan;
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  return { scan: await pending, cached: false };
}
