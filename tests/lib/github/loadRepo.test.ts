import { describe, expect, it } from "vitest";
import { MemoryCache } from "@/lib/github/cache";
import { RepoError } from "@/lib/github/errors";
import { HARD_ENTRY_LIMIT, REF_TTL_MS, loadRepo } from "@/lib/github/loadRepo";
import { SMALL_TREE, blob } from "../../fixtures/trees";
import { SHA, fakeApi } from "../../fixtures/fakeApi";

const URL_ = "https://github.com/acme/todo";

describe("loadRepo", () => {
  it("builds a RepoModel using the canonical owner name and resolved SHA", async () => {
    const api = fakeApi({ entries: SMALL_TREE });
    const { repo, cached } = await loadRepo(URL_, null, { api, cache: new MemoryCache() });
    expect(cached).toBe(false);
    expect(repo.id).toBe(`github:Acme/todo@${SHA}`);
    expect(repo.source).toMatchObject({ ref: "main", defaultBranch: "main", sha: SHA });
    expect(repo.stats.truncated).toBe(false);
  });

  it("serves the second request for the same SHA from the cache", async () => {
    const api = fakeApi({ entries: SMALL_TREE });
    const cache = new MemoryCache();
    const first = await loadRepo(URL_, null, { api, cache });
    const second = await loadRepo(URL_, null, { api, cache });
    expect(second.cached).toBe(true);
    expect(second.repo).toEqual(first.repo);
    expect(api.calls).toMatchObject({ getRepo: 1, getCommitSha: 1, getTree: 1 });
  });

  it("re-resolves the ref after the TTL but still reuses the model for an unchanged SHA", async () => {
    let t = 1_000;
    const cache = new MemoryCache(() => t);
    const api = fakeApi({ entries: SMALL_TREE });
    await loadRepo(URL_, null, { api, cache });
    t += REF_TTL_MS + 1;
    const again = await loadRepo(URL_, null, { api, cache });
    expect(again.cached).toBe(true);
    expect(api.calls).toMatchObject({ getRepo: 2, getCommitSha: 2, getTree: 1 });
  });

  it("shares cache entries across owner/name casing", async () => {
    const api = fakeApi({ entries: SMALL_TREE });
    const cache = new MemoryCache();
    await loadRepo(URL_, null, { api, cache });
    const again = await loadRepo("https://github.com/ACME/TODO", null, { api, cache });
    // Different ref key, but the same resolved commit gives the same model entry.
    expect(again.cached).toBe(true);
  });

  it("uses the ref from the URL, and an explicit ref param wins", async () => {
    const seen: string[] = [];
    const api = fakeApi({ entries: SMALL_TREE });
    api.getCommitSha = async (_o, _n, ref) => {
      seen.push(ref);
      return SHA;
    };
    await loadRepo(`${URL_}/tree/dev`, null, { api, cache: new MemoryCache() });
    await loadRepo(`${URL_}/tree/dev`, "release/1", { api, cache: new MemoryCache() });
    expect(seen).toEqual(["dev", "release/1"]);
  });

  it("applies the file cap and reports truncated", async () => {
    const entries = Array.from({ length: 50 }, (_, i) => blob(`src/f${i}.ts`, i + 1));
    const { repo } = await loadRepo(URL_, null, { api: fakeApi({ entries }), cache: new MemoryCache(), maxFiles: 10 });
    expect(repo.stats.truncated).toBe(true);
    expect(repo.stats.fileCount).toBe(50);
  });

  it("returns TOO_LARGE when GitHub truncated the tree", async () => {
    const api = fakeApi({ entries: SMALL_TREE, truncated: true });
    await expect(loadRepo(URL_, null, { api, cache: new MemoryCache() })).rejects.toMatchObject({ code: "TOO_LARGE" });
  });

  it("returns TOO_LARGE above the hard entry limit", async () => {
    const entries = Array.from({ length: HARD_ENTRY_LIMIT + 1 }, (_, i) => blob(`f${i}.ts`));
    const api = fakeApi({ entries });
    await expect(loadRepo(URL_, null, { api, cache: new MemoryCache() })).rejects.toMatchObject({ code: "TOO_LARGE" });
  });

  it("rejects bad input as typed errors before touching the network", async () => {
    const api = fakeApi({ entries: SMALL_TREE });
    await expect(loadRepo("nope", null, { api, cache: new MemoryCache() })).rejects.toBeInstanceOf(RepoError);
    await expect(loadRepo(URL_, "bad..ref", { api, cache: new MemoryCache() })).rejects.toMatchObject({ code: "INVALID_PARAM" });
    expect(api.calls.getRepo).toBe(0);
  });

  it("propagates typed upstream errors", async () => {
    const api = fakeApi({ entries: SMALL_TREE });
    api.getRepo = async () => {
      throw new RepoError("PRIVATE_OR_MISSING", "missing");
    };
    await expect(loadRepo(URL_, null, { api, cache: new MemoryCache() })).rejects.toMatchObject({ code: "PRIVATE_OR_MISSING", status: 404 });
  });
});
