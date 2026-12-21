import { describe, expect, it, vi } from "vitest";
import { RepoLoadFailure, describeFailure, fetchRepo } from "@/lib/client/fetchRepo";
import { tinyRepo } from "../../fixtures/repos";

const URL_ = "https://github.com/acme/todo";
const jsonResponse = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json", ...(init.headers ?? {}) }, ...init });

const fails = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(RepoLoadFailure);
    return e as RepoLoadFailure;
  }
  throw new Error("expected a RepoLoadFailure");
};

describe("fetchRepo", () => {
  it("returns the repo and the cache flag", async () => {
    const repo = tinyRepo();
    const fetchImpl = vi.fn(async () => jsonResponse({ repo }, { headers: { "X-RepoFable-Cache": "hit" } }));
    const result = await fetchRepo(URL_, { fetchImpl });
    expect(result.cached).toBe(true);
    expect(result.repo.id).toBe(repo.id);
    expect(fetchImpl).toHaveBeenCalledWith(`/api/repo?url=${encodeURIComponent(URL_)}`, expect.anything());
  });

  it("reports a miss when the header says so or is absent", async () => {
    const repo = tinyRepo();
    expect((await fetchRepo(URL_, { fetchImpl: async () => jsonResponse({ repo }, { headers: { "X-RepoFable-Cache": "miss" } }) })).cached).toBe(false);
    expect((await fetchRepo(URL_, { fetchImpl: async () => jsonResponse({ repo }) })).cached).toBe(false);
  });

  it("rejects an invalid URL without calling the server", async () => {
    const fetchImpl = vi.fn();
    const e = await fails(fetchRepo("not a url", { fetchImpl }));
    expect(e.code).toBe("INVALID_URL");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("turns typed API errors into RepoLoadFailure", async () => {
    const body = { error: { code: "PRIVATE_OR_MISSING", message: "Repository not found." } };
    const e = await fails(fetchRepo(URL_, { fetchImpl: async () => jsonResponse(body, { status: 404 }) }));
    expect(e.code).toBe("PRIVATE_OR_MISSING");
    expect(e.message).toBe("Repository not found.");
  });

  it("keeps retryAfterSeconds for rate limits and words the hint", async () => {
    const body = { error: { code: "RATE_LIMITED", message: "Slow down.", retryAfterSeconds: 45 } };
    const e = await fails(fetchRepo(URL_, { fetchImpl: async () => jsonResponse(body, { status: 429 }) }));
    expect(e.code).toBe("RATE_LIMITED");
    expect(describeFailure(e)).toBe("Slow down. Try again in about 45 seconds.");
    expect(describeFailure(new RepoLoadFailure("RATE_LIMITED", "Slow down.", 600))).toBe("Slow down. Try again in about 10 minutes.");
    expect(describeFailure(new RepoLoadFailure("NOT_FOUND", "Nope."))).toBe("Nope.");
  });

  it("maps network failures, bad JSON and malformed bodies", async () => {
    expect((await fails(fetchRepo(URL_, { fetchImpl: async () => Promise.reject(new TypeError("Failed to fetch")) }))).code).toBe("NETWORK");
    expect((await fails(fetchRepo(URL_, { fetchImpl: async () => new Response("<html>", { status: 502 }) }))).code).toBe("UPSTREAM_ERROR");
    expect((await fails(fetchRepo(URL_, { fetchImpl: async () => jsonResponse({ nope: 1 }, { status: 500 }) }))).code).toBe("UPSTREAM_ERROR");
    expect((await fails(fetchRepo(URL_, { fetchImpl: async () => jsonResponse({ repo: { schemaVersion: 2 } }) }))).code).toBe("UPSTREAM_ERROR");
  });

  it("rethrows aborts untouched so the UI can ignore them", async () => {
    const ac = new AbortController();
    ac.abort();
    const fetchImpl = async () => Promise.reject(new DOMException("Aborted", "AbortError"));
    await expect(fetchRepo(URL_, { fetchImpl, signal: ac.signal })).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("fetchRepo ref", () => {
  it("sends the chosen ref to the API", async () => {
    const urls: string[] = [];
    const fetchImpl = (async (u: string) => {
      urls.push(u);
      return new Response(JSON.stringify({ error: { code: "REF_NOT_FOUND", message: "x" } }), { status: 404 });
    }) as unknown as typeof fetch;
    await fetchRepo("https://github.com/a/b", { ref: "feat/x", fetchImpl }).catch(() => {});
    expect(urls[0]).toBe("/api/repo?url=https%3A%2F%2Fgithub.com%2Fa%2Fb&ref=feat%2Fx");
  });
});
