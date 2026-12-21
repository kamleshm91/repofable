import { RepoError } from "./errors";

export interface ParsedRepoUrl {
  owner: string;
  name: string;
  ref?: string;
}

// GitHub usernames: alphanumeric or single hyphens, max 39 chars.
const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;
const MAX_URL_LENGTH = 300;
const MAX_REF_LENGTH = 200;
// Characters git forbids in ref names, plus a space.
const FORBIDDEN_REF_CHARS = new Set([" ", "~", "^", ":", "?", "*", "[", "\\"]);

const invalidUrl = (why: string) =>
  new RepoError(
    "INVALID_URL",
    `Not a valid GitHub repository URL (${why}). Expected https://github.com/owner/repo`,
  );

function hasControlChar(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) return true;
  }
  return false;
}

/** Validates a branch, tag or commit ref. Rejects anything git itself would refuse. */
export function validateRef(ref: string): string {
  const bad =
    ref.length === 0 ||
    ref.length > MAX_REF_LENGTH ||
    hasControlChar(ref) ||
    [...ref].some((c) => FORBIDDEN_REF_CHARS.has(c)) ||
    ref.includes("..") ||
    ref.includes("//") ||
    ref.includes("@{") ||
    ref.startsWith("/") ||
    ref.endsWith("/") ||
    ref.startsWith("-") ||
    ref.endsWith(".lock") ||
    ref.endsWith(".");
  if (bad) throw new RepoError("INVALID_PARAM", "The branch or ref name is not valid.");
  return ref;
}

/**
 * Strict parser: only https://github.com/{owner}/{repo}, optionally followed by
 * `/tree/{ref}`. A ref may contain slashes, so everything after `/tree/` is the ref;
 * a URL pointing at a sub-folder (`/tree/main/src`) therefore resolves to a ref that
 * does not exist and surfaces as NOT_FOUND.
 */
export function parseRepoUrl(input: string): ParsedRepoUrl {
  const raw = input.trim();
  if (raw.length === 0 || raw.length > MAX_URL_LENGTH) throw invalidUrl("empty or too long");

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw invalidUrl("could not be parsed");
  }
  if (url.protocol !== "https:") throw invalidUrl("must use https");
  if (url.hostname !== "github.com" && url.hostname !== "www.github.com") {
    throw invalidUrl("host must be github.com");
  }
  if (url.username || url.password || url.port) throw invalidUrl("unexpected credentials or port");

  // Query string and fragment are ignored: pasted links often carry them.
  const path = url.pathname.endsWith("/") ? url.pathname.slice(0, -1) : url.pathname;
  const parts = path.split("/").slice(1);
  if (parts.length < 2 || parts.some((p) => p === "")) throw invalidUrl("missing owner or repo");

  const owner = parts[0];
  const name = parts[1].replace(/\.git$/, "");
  if (!OWNER_RE.test(owner)) throw invalidUrl("invalid owner");
  if (!NAME_RE.test(name) || name === "." || name === "..") throw invalidUrl("invalid repo name");

  const rest = parts.slice(2);
  if (rest.length === 0) return { owner, name };
  if (rest[0] !== "tree" || rest.length < 2) throw invalidUrl("only /tree/<branch> links are supported");

  let ref: string;
  try {
    ref = rest.slice(1).map(decodeURIComponent).join("/");
  } catch {
    throw invalidUrl("bad percent-encoding in branch name");
  }
  return { owner, name, ref: validateRef(ref) };
}
