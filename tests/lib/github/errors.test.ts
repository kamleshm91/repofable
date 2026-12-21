import { describe, expect, it } from "vitest";
import { isRateLimited, mapGitHubError } from "@/lib/github/api";
import { FsCache } from "@/lib/github/cache";
import { RepoError } from "@/lib/github/errors";
import { errorResponse } from "@/lib/github/http";
import { mkdtemp, rm, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const missing = { code: "PRIVATE_OR_MISSING" as const, message: "nope" };
const httpErr = (status: number, headers: Record<string, string> = {}, message = "") => ({
  status,
  message,
  response: { headers },
});

describe("mapGitHubError", () => {
  it("maps 404 using the caller's meaning", () => {
    expect(mapGitHubError(httpErr(404), missing)).toMatchObject({ code: "PRIVATE_OR_MISSING", status: 404 });
    expect(mapGitHubError(httpErr(404), { code: "NOT_FOUND", message: "x" })).toMatchObject({ code: "NOT_FOUND" });
  });

  it("detects primary rate limits (403 with exhausted quota) and computes retry time", () => {
    const e = httpErr(403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(1_000 + 90) });
    const mapped = mapGitHubError(e, missing, 1_000_000);
    expect(mapped).toMatchObject({ code: "RATE_LIMITED", status: 429, retryAfterSeconds: 90 });
  });

  it("detects secondary rate limits and 429s", () => {
    expect(mapGitHubError(httpErr(403, { "retry-after": "30" }), missing)).toMatchObject({ code: "RATE_LIMITED", retryAfterSeconds: 30 });
    expect(mapGitHubError(httpErr(403, {}, "You have exceeded a secondary rate limit"), missing)).toMatchObject({ code: "RATE_LIMITED" });
    expect(mapGitHubError(httpErr(429), missing)).toMatchObject({ code: "RATE_LIMITED" });
  });

  it("does not mistake an ordinary 403 for a rate limit", () => {
    expect(isRateLimited(httpErr(403, { "x-ratelimit-remaining": "42" }, "Forbidden"))).toBe(false);
  });

  it("maps empty repo and bad ref to NOT_FOUND, bad token and network failures to UPSTREAM_ERROR", () => {
    expect(mapGitHubError(httpErr(409), missing).code).toBe("NOT_FOUND");
    expect(mapGitHubError(httpErr(422), missing).code).toBe("NOT_FOUND");
    expect(mapGitHubError(httpErr(401), missing).code).toBe("UPSTREAM_ERROR");
    expect(mapGitHubError(new TypeError("fetch failed"), missing).code).toBe("UPSTREAM_ERROR");
    expect(mapGitHubError(undefined, missing).code).toBe("UPSTREAM_ERROR");
  });

  it("passes RepoErrors through untouched", () => {
    const e = new RepoError("TOO_LARGE", "big");
    expect(mapGitHubError(e, missing)).toBe(e);
  });
});

describe("errorResponse", () => {
  it("serialises typed errors with status, body and Retry-After", async () => {
    const res = errorResponse(new RepoError("RATE_LIMITED", "slow down", { retryAfterSeconds: 12 }));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("12");
    expect(await res.json()).toEqual({ error: { code: "RATE_LIMITED", message: "slow down", retryAfterSeconds: 12 } });
  });

  it("rethrows Next.js control-flow errors", () => {
    const signal = Object.assign(new Error("bail out"), { digest: "DYNAMIC_SERVER_USAGE" });
    expect(() => errorResponse(signal)).toThrow(signal);
  });

  it("hides details of unexpected errors", async () => {
    const res = errorResponse(new Error("secret path /etc/x"));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error.code).toBe("INTERNAL");
    expect(JSON.stringify(body)).not.toContain("secret");
  });
});

describe("FsCache", () => {
  it("round-trips, expires entries, and treats corrupt files as misses", async () => {
    const dir = await mkdtemp(join(tmpdir(), "repofable-cache-"));
    try {
      let t = 100;
      const cache = new FsCache(dir, () => t);
      expect(await cache.get("k")).toBeUndefined();

      await cache.set("model/a/b@sha", { x: [1, 2] });
      expect(await cache.get("model/a/b@sha")).toEqual({ x: [1, 2] });

      await cache.set("ttl", "v", { ttlMs: 50 });
      t = 149;
      expect(await cache.get("ttl")).toBe("v");
      t = 150;
      expect(await cache.get("ttl")).toBeUndefined();

      // Keys differing only in unsafe characters must not collide.
      await cache.set("a/b", 1);
      await cache.set("a_b", 2);
      expect(await cache.get("a/b")).toBe(1);
      expect(await cache.get("a_b")).toBe(2);

      const files = await readdir(dir);
      await writeFile(join(dir, files.find((f) => f.startsWith("model_a_b"))!), "{not json");
      expect(await cache.get("model/a/b@sha")).toBeUndefined();
      expect(files.some((f) => f.endsWith(".tmp"))).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
