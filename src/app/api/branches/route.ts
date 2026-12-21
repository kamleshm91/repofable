import { RepoError } from "@/lib/github/errors";
import { errorResponse } from "@/lib/github/http";
import { limit } from "@/lib/github/rateLimit";
import { loadBranches } from "@/lib/github/loadBranches";
import { getServerContext } from "@/lib/github/server";

export async function GET(request: Request) {
  // Read outside the try: see the note in api/repo/route.ts.
  const params = new URL(request.url).searchParams;
  try {
    limit(request, "branches");
    const url = params.get("url");
    if (!url) throw new RepoError("INVALID_URL", "Missing the `url` parameter.");
    const { api, cache } = getServerContext();
    return Response.json(await loadBranches(url, { api, cache }), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
