import { detectLanguage, getExtension } from "@/lib/model/language";
import type { FileResponse } from "@/types";
import type { GitHubApi } from "./api";
import { RepoError } from "./errors";

/** Default cap on returned text, in bytes. */
export const MAX_FILE_BYTES = 500 * 1024;

const REPO_ID_RE = /^github:([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})@([0-9a-f]{7,40})$/;

export function parseRepoId(id: string): { owner: string; name: string; sha: string } {
  const m = REPO_ID_RE.exec(id);
  if (!m) throw new RepoError("INVALID_PARAM", "Invalid repo id.");
  return { owner: m[1], name: m[2], sha: m[3] };
}

export function validateFilePath(path: string): string {
  const bad =
    path.length === 0 ||
    path.length > 1000 ||
    path.startsWith("/") ||
    path.endsWith("/") ||
    path.includes("\\") ||
    path.includes("\u0000") ||
    path.split("/").some((s) => s === "" || s === "." || s === "..");
  if (bad) throw new RepoError("INVALID_PARAM", "Invalid file path.");
  return path;
}

export async function loadFile(
  repoId: string,
  path: string,
  deps: { api: GitHubApi; maxBytes?: number },
): Promise<FileResponse> {
  const { owner, name, sha } = parseRepoId(repoId);
  validateFilePath(path);
  const maxBytes = deps.maxBytes ?? MAX_FILE_BYTES;

  const text = await deps.api.getFileText(owner, name, sha, path);
  // NUL bytes never occur in source text, so they reliably flag binary content.
  if (text.slice(0, 8000).includes("\u0000")) {
    throw new RepoError("BINARY_FILE", "This is a binary file and cannot be displayed.");
  }

  const bytes = Buffer.from(text, "utf8");
  if (bytes.length <= maxBytes) {
    return { path, language: detectLanguage(getExtension(path)), content: text, truncated: false };
  }
  // Cutting mid-character leaves a trailing U+FFFD; drop it.
  const content = bytes.subarray(0, maxBytes).toString("utf8").replace(/\uFFFD+$/, "");
  return { path, language: detectLanguage(getExtension(path)), content, truncated: true };
}
