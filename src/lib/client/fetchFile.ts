import { RepoLoadFailure } from "./fetchRepo";
import type { ApiErrorBody, FileResponse } from "@/types";

const NETWORK_MESSAGE = "Could not reach the server. Check your connection and try again.";
const UNEXPECTED = "The server sent an unexpected response. Please try again.";

function isApiError(body: unknown): body is ApiErrorBody {
  const error = (body as ApiErrorBody | null)?.error;
  return typeof error?.code === "string" && typeof error?.message === "string";
}

/** Source text of one file at the repo's commit. Throws RepoLoadFailure (BINARY_FILE, NOT_FOUND, NETWORK ...). */
export async function fetchFile(repoId: string, path: string, options: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {}): Promise<FileResponse> {
  const doFetch = options.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`/api/file?repo=${encodeURIComponent(repoId)}&path=${encodeURIComponent(path)}`, { signal: options.signal });
  } catch (e) {
    if (options.signal?.aborted) throw e;
    throw new RepoLoadFailure("NETWORK", NETWORK_MESSAGE);
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new RepoLoadFailure("UPSTREAM_ERROR", UNEXPECTED);
  }
  if (!res.ok) {
    if (isApiError(body)) throw new RepoLoadFailure(body.error.code, body.error.message, body.error.retryAfterSeconds);
    throw new RepoLoadFailure("UPSTREAM_ERROR", UNEXPECTED);
  }
  const file = body as Partial<FileResponse> | null;
  if (typeof file?.content !== "string" || typeof file.path !== "string") throw new RepoLoadFailure("UPSTREAM_ERROR", UNEXPECTED);
  return file as FileResponse;
}

/**
 * Remembers loaded files for the session. Concurrent requests for the same file share one fetch,
 * and failures are not kept, so a retry actually retries. A commit's files never change, so no expiry is needed.
 */
export class FileCache<T> {
  private readonly done = new Map<string, T>();
  private readonly pending = new Map<string, Promise<T>>();

  peek(key: string): T | undefined {
    return this.done.get(key);
  }

  get(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.done.get(key);
    if (hit !== undefined) return Promise.resolve(hit);
    let p = this.pending.get(key);
    if (!p) {
      p = load().then(
        (value) => {
          this.done.set(key, value);
          this.pending.delete(key);
          return value;
        },
        (e: unknown) => {
          this.pending.delete(key);
          throw e;
        },
      );
      this.pending.set(key, p);
    }
    return p;
  }
}
