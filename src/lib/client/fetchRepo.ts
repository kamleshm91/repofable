import { RepoError } from "@/lib/github/errors";
import { parseRepoUrl } from "@/lib/github/url";
import type { ApiErrorBody, BranchesResponse, HistoryModel, RepoErrorCode, RepoModel, RepoResponse, ScanResponse } from "@/types";

/** A failure to load a repo, shaped for display. `NETWORK` means the request never got an answer. */
export class RepoLoadFailure extends Error {
  readonly code: RepoErrorCode | "NETWORK";
  readonly retryAfterSeconds?: number;

  constructor(code: RepoErrorCode | "NETWORK", message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = "RepoLoadFailure";
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const NETWORK_MESSAGE = "Could not reach the server. Check your connection and try again.";

function isApiError(body: unknown): body is ApiErrorBody {
  const error = (body as ApiErrorBody | null)?.error;
  return typeof error?.code === "string" && typeof error?.message === "string";
}

export interface FetchRepoOptions {
  /** Branch, tag or commit. Without it the repository's default branch is used. */
  ref?: string | null;
  signal?: AbortSignal;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
}

/**
 * Loads a repo through `/api/repo`. The URL is checked with the same parser the server uses,
 * so obvious typos fail instantly without a round trip. Every failure is a RepoLoadFailure.
 */
export async function fetchRepo(
  url: string,
  options: FetchRepoOptions = {},
): Promise<{ repo: RepoModel; cached: boolean }> {
  try {
    parseRepoUrl(url);
  } catch (e) {
    if (e instanceof RepoError) throw new RepoLoadFailure(e.code, e.message);
    throw e;
  }

  const doFetch = options.fetchImpl ?? fetch;
  let res: Response;
  try {
    const query = `url=${encodeURIComponent(url)}${options.ref ? `&ref=${encodeURIComponent(options.ref)}` : ""}`;
    res = await doFetch(`/api/repo?${query}`, { signal: options.signal });
  } catch (e) {
    if (options.signal?.aborted) throw e; // a cancelled request is not an error to show
    throw new RepoLoadFailure("NETWORK", NETWORK_MESSAGE);
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new RepoLoadFailure("UPSTREAM_ERROR", "The server sent an unexpected response. Please try again.");
  }

  if (!res.ok) {
    if (isApiError(body)) throw new RepoLoadFailure(body.error.code, body.error.message, body.error.retryAfterSeconds);
    throw new RepoLoadFailure("UPSTREAM_ERROR", "The server sent an unexpected response. Please try again.");
  }
  const repo = (body as RepoResponse | null)?.repo;
  if (!repo || repo.schemaVersion !== 1) {
    throw new RepoLoadFailure("UPSTREAM_ERROR", "The server sent an unexpected response. Please try again.");
  }
  return { repo, cached: res.headers.get("X-RepoFable-Cache") === "hit" };
}

/** Text for the error panel. Adds a retry hint for rate limits. */
export function describeFailure(error: RepoLoadFailure): string {
  if (error.code === "RATE_LIMITED" && error.retryAfterSeconds) {
    const mins = Math.ceil(error.retryAfterSeconds / 60);
    const wait = error.retryAfterSeconds < 90 ? `${error.retryAfterSeconds} seconds` : `${mins} minutes`;
    return `${error.message} Try again in about ${wait}.`;
  }
  return error.message;
}

/** Branch names for a repository URL, for the pickers. Failures become RepoLoadFailure like every other client fetch. */
export async function fetchBranches(url: string, options: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {}): Promise<BranchesResponse> {
  try {
    parseRepoUrl(url);
  } catch (e) {
    if (e instanceof RepoError) throw new RepoLoadFailure(e.code, e.message);
    throw e;
  }
  const doFetch = options.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`/api/branches?url=${encodeURIComponent(url)}`, { signal: options.signal });
  } catch (e) {
    if (options.signal?.aborted) throw e;
    throw new RepoLoadFailure("NETWORK", NETWORK_MESSAGE);
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new RepoLoadFailure("UPSTREAM_ERROR", "The server sent an unexpected response. Please try again.");
  }
  if (!res.ok) {
    if (isApiError(body)) throw new RepoLoadFailure(body.error.code, body.error.message, body.error.retryAfterSeconds);
    throw new RepoLoadFailure("UPSTREAM_ERROR", "The server sent an unexpected response. Please try again.");
  }
  const data = body as Partial<BranchesResponse> | null;
  if (typeof data?.defaultBranch !== "string" || !Array.isArray(data.branches)) {
    throw new RepoLoadFailure("UPSTREAM_ERROR", "The server sent an unexpected response. Please try again.");
  }
  return { defaultBranch: data.defaultBranch, branches: data.branches.filter((b): b is string => typeof b === "string"), truncated: Boolean(data.truncated) };
}

/** The commit window for the time slider, through `/api/history`. Failures are RepoLoadFailure, like every other fetch. */
export async function fetchHistory(
  url: string,
  options: { ref?: string | null; limit?: number; signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<HistoryModel> {
  try {
    parseRepoUrl(url);
  } catch (e) {
    if (e instanceof RepoError) throw new RepoLoadFailure(e.code, e.message);
    throw e;
  }
  const doFetch = options.fetchImpl ?? fetch;
  const query = `url=${encodeURIComponent(url)}${options.ref ? `&ref=${encodeURIComponent(options.ref)}` : ""}${options.limit ? `&limit=${options.limit}` : ""}`;
  let res: Response;
  try {
    res = await doFetch(`/api/history?${query}`, { signal: options.signal });
  } catch (e) {
    if (options.signal?.aborted) throw e;
    throw new RepoLoadFailure("NETWORK", NETWORK_MESSAGE);
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new RepoLoadFailure("UPSTREAM_ERROR", "The server sent an unexpected response. Please try again.");
  }
  if (!res.ok) {
    if (isApiError(body)) throw new RepoLoadFailure(body.error.code, body.error.message, body.error.retryAfterSeconds);
    throw new RepoLoadFailure("UPSTREAM_ERROR", "The server sent an unexpected response. Please try again.");
  }
  const history = (body as { history?: HistoryModel } | null)?.history;
  if (!history || !Array.isArray(history.commits) || typeof history.firstSeen !== "object") {
    throw new RepoLoadFailure("UPSTREAM_ERROR", "The server sent an unexpected response. Please try again.");
  }
  return history;
}

/** The deep scan through `/api/scan`: the server downloads the source archive and reads every supported file. Can take a while. */
export async function fetchScan(url: string, options: { ref?: string | null; signal?: AbortSignal; fetchImpl?: typeof fetch } = {}): Promise<ScanResponse> {
  try {
    parseRepoUrl(url);
  } catch (e) {
    if (e instanceof RepoError) throw new RepoLoadFailure(e.code, e.message);
    throw e;
  }
  const doFetch = options.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`/api/scan?url=${encodeURIComponent(url)}${options.ref ? `&ref=${encodeURIComponent(options.ref)}` : ""}`, { signal: options.signal });
  } catch (e) {
    if (options.signal?.aborted) throw e;
    throw new RepoLoadFailure("NETWORK", NETWORK_MESSAGE);
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new RepoLoadFailure("UPSTREAM_ERROR", "The server sent an unexpected response. Please try again.");
  }
  if (!res.ok) {
    if (isApiError(body)) throw new RepoLoadFailure(body.error.code, body.error.message, body.error.retryAfterSeconds);
    throw new RepoLoadFailure("UPSTREAM_ERROR", "The server sent an unexpected response. Please try again.");
  }
  const scan = (body as { scan?: ScanResponse } | null)?.scan;
  if (!scan || typeof scan.sha !== "string" || typeof scan.files !== "object") throw new RepoLoadFailure("UPSTREAM_ERROR", "The server sent an unexpected response. Please try again.");
  return scan;
}
