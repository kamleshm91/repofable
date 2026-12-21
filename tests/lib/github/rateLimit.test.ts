import { describe, expect, it } from "vitest";
import { LIMITS, RateLimiter, clientOf } from "@/lib/github/rateLimit";

describe("RateLimiter", () => {
  it("allows a burst up to the limit, then refuses with a retry time", () => {
    const t = 0;
    const rl = new RateLimiter(() => t);
    for (let i = 0; i < LIMITS.scan; i++) rl.take("a", "scan");
    expect(() => rl.take("a", "scan")).toThrowError(/fast/);
    try {
      rl.take("a", "scan");
    } catch (e) {
      expect((e as { code: string; retryAfterSeconds: number }).code).toBe("RATE_LIMITED");
      expect((e as { retryAfterSeconds: number }).retryAfterSeconds).toBeGreaterThan(0);
    }
  });
  it("refills over time and keeps clients and kinds apart", () => {
    let t = 0;
    const rl = new RateLimiter(() => t);
    for (let i = 0; i < LIMITS.scan; i++) rl.take("a", "scan");
    expect(() => rl.take("b", "scan")).not.toThrow();
    expect(() => rl.take("a", "repo")).not.toThrow();
    t += 60_000 / LIMITS.scan + 1;
    expect(() => rl.take("a", "scan")).not.toThrow();
  });
  it("forgets the least recently used clients beyond its cap", () => {
    const rl = new RateLimiter(() => 0, 3);
    for (const c of ["a", "b", "c", "d"]) rl.take(c, "repo");
    expect(() => rl.take("a", "repo")).not.toThrow(); // "a" was dropped, so it starts fresh
  });
  it("reads the client from the forwarding header", () => {
    expect(clientOf(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe("1.2.3.4");
    expect(clientOf(new Headers())).toBe("unknown");
  });
});
