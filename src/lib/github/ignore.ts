import { detectLanguage, getExtension } from "@/lib/model/language";

/** Files above this size are not parsed (docs/architecture.md section 5). */
export const MAX_PARSE_BYTES = 500 * 1024;

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  "coverage",
  "vendor",
  // Python equivalents of build output and dependencies.
  "__pycache__",
  ".venv",
]);

const IGNORED_FILE_NAMES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "bun.lock",
  "npm-shrinkwrap.json",
  "poetry.lock",
  "pipfile.lock",
  "uv.lock",
  "cargo.lock",
  "gemfile.lock",
  "composer.lock",
  "go.sum",
]);

const IGNORED_EXTENSIONS = new Set([
  // images
  "png", "jpg", "jpeg", "gif", "webp", "avif", "ico", "bmp", "tif", "tiff", "svg", "psd",
  // fonts
  "woff", "woff2", "ttf", "otf", "eot",
  // binaries, archives, media, compiled output
  "exe", "dll", "so", "dylib", "bin", "o", "a", "class", "jar", "pyc", "pyo", "wasm", "node",
  "zip", "tar", "gz", "tgz", "bz2", "xz", "7z", "rar",
  "pdf", "mp3", "mp4", "mov", "avi", "webm", "ogg", "wav", "flac",
  // source maps, lock-style files
  "map", "lock",
]);

/**
 * Decides whether a blob is left out of the town entirely.
 * Oversized code stays (it becomes an unparsed building); oversized non-code is dropped
 * because it is almost always data or generated output.
 */
export function shouldIgnore(path: string, bytes: number): boolean {
  const segments = path.split("/");
  const fileName = segments[segments.length - 1];

  for (let i = 0; i < segments.length - 1; i++) {
    if (IGNORED_DIRS.has(segments[i])) return true;
  }
  if (IGNORED_FILE_NAMES.has(fileName.toLowerCase())) return true;
  if (/\.min\.[a-z0-9]+$/i.test(fileName)) return true;

  const ext = getExtension(fileName);
  if (IGNORED_EXTENSIONS.has(ext)) return true;

  if (bytes > MAX_PARSE_BYTES && detectLanguage(ext) === "other") return true;
  return false;
}
