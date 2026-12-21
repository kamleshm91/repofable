import { describe, expect, it } from "vitest";
import { loadFile, parseRepoId, validateFilePath } from "@/lib/github/loadFile";
import { SHA, fakeApi } from "../../fixtures/fakeApi";

const ID = `github:acme/todo@${SHA}`;

describe("parseRepoId", () => {
  it("parses a valid id", () => {
    expect(parseRepoId(ID)).toEqual({ owner: "acme", name: "todo", sha: SHA });
    expect(parseRepoId("github:a/b.c@a1b2c3d").sha).toBe("a1b2c3d");
  });
  it.each(["", "github:acme/todo", "github:acme/todo@XYZ", "gitlab:a/b@abc1234", `github:a/b@${SHA}:extra`, "github:../x@abc1234"])(
    "rejects %j",
    (id) => expect(() => parseRepoId(id)).toThrow(/Invalid repo id/),
  );
});

describe("validateFilePath", () => {
  it.each(["a.ts", "src/lib/a.ts", ".github/workflows/ci.yml"])("accepts %s", (p) => expect(validateFilePath(p)).toBe(p));
  it.each(["", "/etc/passwd", "../x", "a/../b", "a//b", "a/./b", "a/", "a\\b", "a\u0000b"])("rejects %j", (p) =>
    expect(() => validateFilePath(p)).toThrow(/Invalid file path/),
  );
});

describe("loadFile", () => {
  it("returns content, language and truncated=false", async () => {
    const api = fakeApi({ entries: [], files: { "src/a.ts": "export const a = 1;\n" } });
    expect(await loadFile(ID, "src/a.ts", { api })).toEqual({
      path: "src/a.ts",
      language: "typescript",
      content: "export const a = 1;\n",
      truncated: false,
    });
  });

  it("truncates content above the size limit without splitting characters", async () => {
    const api = fakeApi({ entries: [], files: { "big.py": "é".repeat(100) } }); // 200 bytes
    const res = await loadFile(ID, "big.py", { api, maxBytes: 51 });
    expect(res.truncated).toBe(true);
    expect(res.content).toBe("é".repeat(25));
    expect(res.language).toBe("python");
  });

  it("rejects binary content", async () => {
    const api = fakeApi({ entries: [], files: { "x.dat": "AB\u0000CD" } });
    await expect(loadFile(ID, "x.dat", { api })).rejects.toMatchObject({ code: "BINARY_FILE", status: 415 });
  });

  it("validates inputs before calling GitHub", async () => {
    const api = fakeApi({ entries: [] });
    await expect(loadFile("bad", "a.ts", { api })).rejects.toMatchObject({ code: "INVALID_PARAM" });
    await expect(loadFile(ID, "../a.ts", { api })).rejects.toMatchObject({ code: "INVALID_PARAM" });
    expect(api.calls.getFileText).toBe(0);
  });
});
