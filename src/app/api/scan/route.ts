import { RepoError } from "@/lib/github/errors";
import { errorResponse } from "@/lib/github/http";
import { limit } from "@/lib/github/rateLimit";
import { getServerContext } from "@/lib/github/server";
import { loadScan } from "@/lib/scan/loadScan";

export const maxDuration = 300;

export async function GET(request: Request) {
  // Read outside the try: see the note in api/repo/route.ts.
  const params = new URL(request.url).searchParams;
  try {
    limit(request, "scan");
    const url = params.get("url");
    if (!url) throw new RepoError("INVALID_URL", "Missing the `url` parameter.");
    const { api, cache, maxFiles } = getServerContext();
    const { scan, cached } = await loadScan(url, params.get("ref"), { api, cache, maxFiles });
    return Response.json({ scan }, { headers: { "Cache-Control": "no-store", "X-RepoFable-Cache": cached ? "hit" : "miss" } });
  } catch (e) {
    return errorResponse(e);
  }
}
