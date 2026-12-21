import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Small interface from day one (docs/architecture.md section 4) so the file-system
 * implementation can later be swapped for Redis, KV or Postgres.
 */
export interface Cache {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T, opts?: { ttlMs?: number }): Promise<void>;
}

interface Entry<T> {
  expiresAt?: number;
  value: T;
}

export class FsCache implements Cache {
  constructor(
    private readonly dir: string,
    private readonly now: () => number = Date.now,
  ) {}

  // The readable prefix helps humans browsing .cache; the hash keeps distinct keys distinct.
  private fileFor(key: string): string {
    const hash = createHash("sha256").update(key).digest("hex").slice(0, 16);
    const readable = key.replace(/[^A-Za-z0-9._@-]+/g, "_").slice(0, 100);
    return join(this.dir, `${readable}.${hash}.json`);
  }

  async get<T>(key: string): Promise<T | undefined> {
    try {
      const entry = JSON.parse(await readFile(this.fileFor(key), "utf8")) as Entry<T>;
      if (entry.expiresAt !== undefined && entry.expiresAt <= this.now()) return undefined;
      return entry.value;
    } catch {
      // Missing or corrupt entries are just misses: the cache is never the source of truth.
      return undefined;
    }
  }

  async set<T>(key: string, value: T, opts: { ttlMs?: number } = {}): Promise<void> {
    const entry: Entry<T> = { value };
    if (opts.ttlMs !== undefined) entry.expiresAt = this.now() + opts.ttlMs;
    const file = this.fileFor(key);
    try {
      await mkdir(this.dir, { recursive: true });
      // Write then rename so a concurrent reader never sees half a file.
      const tmp = `${file}.${randomUUID()}.tmp`;
      await writeFile(tmp, JSON.stringify(entry), "utf8");
      await rename(tmp, file);
    } catch {
      // A read-only or full disk must not fail the request that was just served: the cache only saves time.
    }
  }
}

/** In-memory implementation, used by tests. */
export class MemoryCache implements Cache {
  private readonly store = new Map<string, string>();
  constructor(private readonly now: () => number = Date.now) {}

  async get<T>(key: string): Promise<T | undefined> {
    const raw = this.store.get(key);
    if (raw === undefined) return undefined;
    const entry = JSON.parse(raw) as Entry<T>;
    if (entry.expiresAt !== undefined && entry.expiresAt <= this.now()) return undefined;
    return entry.value;
  }

  async set<T>(key: string, value: T, opts: { ttlMs?: number } = {}): Promise<void> {
    const entry: Entry<T> = { value };
    if (opts.ttlMs !== undefined) entry.expiresAt = this.now() + opts.ttlMs;
    this.store.set(key, JSON.stringify(entry));
  }
}
