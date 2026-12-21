import { describe, expect, it, vi } from "vitest";

// A grammar that cannot load (network error, missing file) must degrade, not throw.
vi.mock("@/lib/parser/init", () => ({
  getParser: () => Promise.reject(new Error("wasm failed to load")),
}));

describe("parseFile when the parser cannot be created", () => {
  it("returns a failed result with one whole-file room", async () => {
    const { parseFile } = await import("@/lib/parser/parseFile");
    const r = await parseFile("typescript", "export const a = 1;\nexport const b = 2;\n", { fileId: "F" });
    expect(r.parseStatus).toBe("failed");
    expect(r.symbols).toHaveLength(1);
    expect(r.symbols[0]).toMatchObject({ id: "F#(file)@1", startLine: 1, endLine: 2 });
    expect(r.loc).toBe(2);
  });
});
