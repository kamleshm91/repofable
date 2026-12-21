import { describe, expect, it } from "vitest";
import { MemoryCache } from "@/lib/github/cache";
import { loadBranches, orderBranches } from "@/lib/github/loadBranches";
import { SMALL_TREE } from "../../fixtures/trees";
import { fakeApi } from "../../fixtures/fakeApi";

describe("orderBranches", () => {
  it("puts the default branch first and sorts the rest case-insensitively", () => {
    expect(orderBranches(["zeta", "dev", "main", "Alpha", "dev"], "main")).toEqual(["main", "Alpha", "dev", "zeta"]);
  });
});

describe("loadBranches", () => {
  it("lists branches with the default first and caches the answer", async () => {
    const base = fakeApi({ entries: SMALL_TREE });
    let calls = 0;
    const api = { ...base, listBranches: async () => (calls++, { names: ["feature", "main", "bugfix"], truncated: true }) };
    const cache = new MemoryCache();
    const first = await loadBranches("https://github.com/acme/todo", { api, cache });
    expect(first).toEqual({ defaultBranch: "main", branches: ["main", "bugfix", "feature"], truncated: true });
    await loadBranches("https://github.com/acme/todo", { api, cache });
    expect(calls).toBe(1);
  });

  it("rejects an invalid URL before calling GitHub", async () => {
    const api = fakeApi({ entries: SMALL_TREE });
    await expect(loadBranches("nope", { api, cache: new MemoryCache() })).rejects.toMatchObject({ code: "INVALID_URL" });
  });
});
