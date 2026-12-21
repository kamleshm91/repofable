# Deploying RepoFable

RepoFable is a standard Next.js app, so it runs on Vercel, or on any Node host with `npm run build && npm start`.
This was prepared in Phase 12; it has **not** been deployed yet (that needs your hosting account and token).

## Steps (Vercel)
1. Import the repository in Vercel. Framework preset: Next.js. No build settings to change.
2. Add environment variables (Project Settings, Environment Variables):
   - `GITHUB_TOKEN` (required in practice). A fine-grained token with no permissions, or a classic token with no scopes, is enough for public repositories. Without it GitHub allows 60 requests an hour for the whole server, which a single history load can use up.
   - `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` (optional) for privacy-friendly analytics.
   - `NEXT_PUBLIC_FEEDBACK_URL` (optional) for the Feedback links.
3. Deploy, then open the three demo repos from the landing page (`octocat/Hello-World`, `pallets/flask`, `vuejs/core`), run a Deep scan on flask, and open History.

## Things to know
- **Rate limiting** is built in (`src/lib/github/rateLimit.ts`): per client address, per minute: 20 town builds, 90 file reads, 30 branch lists, 6 history loads, 3 deep scans. It is in memory, so on a serverless host each instance counts separately. It stops a runaway client, not a determined one. For a hard limit, put it in front (Vercel Firewall, or a shared store such as Upstash).
- **Cache.** Results are cached on disk by commit (`src/lib/github/cache.ts`). On Vercel the disk is temporary and per instance, so the cache helps within a warm instance only, and a failed write never fails a request. For a persistent cache, implement the small `Cache` interface (`get`, `set` with a TTL) over Redis or Vercel KV and return it from `getServerContext()` in `src/lib/github/server.ts`. Nothing else changes.
- **Deep scan** downloads a whole archive and can take up to a minute on big repositories; `/api/scan` sets `maxDuration` to 300 seconds, which needs a plan that allows it (on the Hobby plan lower it to 60).
- **Security headers** are set in `next.config.ts` (nosniff, referrer policy, frame options, permissions policy). Source code from repositories is shown as text only; a test checks that nothing uses `innerHTML`.
- **Privacy.** No accounts, no cookies, no personal data. Repository data is public and cached. Analytics load only if `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` is set.
- The `GITHUB_TOKEN` stays on the server. It is never sent to the browser, and `.env.local` is git-ignored.
