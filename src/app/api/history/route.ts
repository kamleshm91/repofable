import { RepoError } from "@/lib/github/errors";
import { errorResponse } from "@/lib/github/http";
import { limit as rateLimit } from "@/lib/github/rateLimit";
import { getServerContext } from "@/lib/github/server";
import { loadHistory, parseLimit } from "@/lib/history/loadHistory";

export async function GET(request: Request) {
  // Read outside the try: see the note in api/repo/route.ts.
  const params = new URL(request.url).searchParams;
  try {
    rateLimit(request, "history");
    const url = params.get("url");
    if (!url) throw new RepoError("INVALID_URL", "Missing the `url` parameter.");
    const limit = parseLimit(params.get("limit"));
    const { api, cache } = getServerContext();
    const { history, cached } = await loadHistory(url, params.get("ref"), limit, { api, cache });
    return Response.json({ history }, { headers: { "Cache-Control": "no-store", "X-RepoFable-Cache": cached ? "hit" : "miss" } });
  } catch (e) {
    return errorResponse(e);
  }
}
