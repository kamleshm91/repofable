import { errorResponse } from "@/lib/github/http";
import { limit } from "@/lib/github/rateLimit";
import { loadRepo } from "@/lib/github/loadRepo";
import { getServerContext } from "@/lib/github/server";
import { RepoError } from "@/lib/github/errors";
import type { RepoResponse } from "@/types";

export async function GET(request: Request) {
  // Read outside the try: with Cache Components, touching request.url during prerender
  // throws a bail-out signal that must reach Next.js, not our error handler.
  const params = new URL(request.url).searchParams;
  try {
    limit(request, "repo");
    const url = params.get("url");
    if (!url) throw new RepoError("INVALID_URL", "Missing the `url` parameter.");

    const { api, cache, maxFiles } = getServerContext();
    const { repo, cached } = await loadRepo(url, params.get("ref"), { api, cache, maxFiles });
    const body: RepoResponse = { repo };
    // The header makes cache behaviour observable without changing the response contract.
    return Response.json(body, {
      headers: { "Cache-Control": "no-store", "X-RepoFable-Cache": cached ? "hit" : "miss" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
