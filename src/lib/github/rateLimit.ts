import { RepoError } from "./errors";

/** Requests per minute per client, by how costly the route is (a scan downloads a whole archive; a file read is one call). */
export const LIMITS = { repo: 20, file: 90, branches: 30, history: 6, scan: 3 } as const;
export type LimitKind = keyof typeof LIMITS;

interface Bucket {
  tokens: number;
  at: number;
}

/**
 * A token bucket per (client, kind), held in memory. On a serverless host each instance has its own
 * buckets, so this blunts a runaway client rather than guaranteeing a global limit; a shared store is
 * the upgrade (docs/deploy.md).
 */
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxClients = 5000,
  ) {}

  /** Takes one token, or throws RATE_LIMITED with the seconds until the next one. */
  take(client: string, kind: LimitKind): void {
    const perMinute = LIMITS[kind];
    const t = this.now();
    const key = `${kind}:${client}`;
    const b = this.buckets.get(key) ?? { tokens: perMinute, at: t };
    b.tokens = Math.min(perMinute, b.tokens + ((t - b.at) / 60_000) * perMinute);
    b.at = t;
    if (b.tokens < 1) {
      this.buckets.set(key, b);
      const retryAfterSeconds = Math.max(1, Math.ceil(((1 - b.tokens) / perMinute) * 60));
      throw new RepoError("RATE_LIMITED", "You are going a little fast. Please wait a moment and try again.", { retryAfterSeconds });
    }
    b.tokens -= 1;
    this.buckets.delete(key); // re-insert so the Map's order is least recently used first
    this.buckets.set(key, b);
    if (this.buckets.size > this.maxClients) this.buckets.delete(this.buckets.keys().next().value as string);
  }
}

/** The caller's address as the host reports it. Falls back to one shared bucket, which is stricter, never looser. */
export function clientOf(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip") || "unknown";
}

const shared = new RateLimiter();

export function limit(request: Request, kind: LimitKind): void {
  shared.take(clientOf(request.headers), kind);
}
