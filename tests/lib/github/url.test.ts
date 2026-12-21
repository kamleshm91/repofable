import { describe, expect, it } from "vitest";
import { RepoError } from "@/lib/github/errors";
import { parseRepoUrl, validateRef } from "@/lib/github/url";

describe("parseRepoUrl", () => {
  it.each([
    ["https://github.com/vercel/next.js", { owner: "vercel", name: "next.js" }],
    ["https://github.com/vercel/next.js/", { owner: "vercel", name: "next.js" }],
    ["https://github.com/vercel/next.js.git", { owner: "vercel", name: "next.js" }],
    ["https://www.github.com/a/b", { owner: "a", name: "b" }],
    ["  https://github.com/a/b  ", { owner: "a", name: "b" }],
    ["https://github.com/a/b?tab=readme#top", { owner: "a", name: "b" }],
    ["https://github.com/a/b/tree/main", { owner: "a", name: "b", ref: "main" }],
    ["https://github.com/a/b/tree/main/", { owner: "a", name: "b", ref: "main" }],
    ["https://github.com/a/b/tree/feature/x-y", { owner: "a", name: "b", ref: "feature/x-y" }],
    ["https://github.com/a/b/tree/v1.2.3", { owner: "a", name: "b", ref: "v1.2.3" }],
    ["https://github.com/a/b/tree/feature%2Fx", { owner: "a", name: "b", ref: "feature/x" }],
  ])("accepts %s", (input, expected) => {
    expect(parseRepoUrl(input)).toEqual(expected);
  });

  it.each([
    "",
    "   ",
    "not a url",
    "github.com/a/b", // no scheme
    "http://github.com/a/b", // not https
    "https://gitlab.com/a/b",
    "https://github.com.evil.com/a/b",
    "https://evil.com/github.com/a/b",
    "https://user:pw@github.com/a/b",
    "https://github.com:8443/a/b",
    "https://github.com/",
    "https://github.com/a",
    "https://github.com//b",
    "https://github.com/-bad/b",
    "https://github.com/a/..",
    "https://github.com/a/b/issues",
    "https://github.com/a/b/tree",
    "https://github.com/a/b/blob/main/x.ts",
    "https://github.com/a/b/tree/a..b",
    "https://github.com/a/b/tree/%E0%A4%A",
    `https://github.com/a/${"x".repeat(300)}`,
  ])("rejects %j with INVALID_URL or INVALID_PARAM", (input) => {
    try {
      parseRepoUrl(input);
      expect.unreachable("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(RepoError);
      expect(["INVALID_URL", "INVALID_PARAM"]).toContain((e as RepoError).code);
    }
  });
});

describe("validateRef", () => {
  it("accepts normal refs", () => {
    for (const r of ["main", "release/1.0", "v2.0.0-rc.1", "a1b2c3d"]) {
      expect(validateRef(r)).toBe(r);
    }
  });
  it("rejects refs git would refuse", () => {
    for (const r of ["", "a b", "a..b", "-x", "/x", "x/", "x.lock", "a~1", "a^", "a:b", "a?b", "a@{1}", "a\\b", "a\u0000b"]) {
      expect(() => validateRef(r), JSON.stringify(r)).toThrow(RepoError);
    }
  });
});
