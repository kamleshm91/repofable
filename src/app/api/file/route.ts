import { RepoError } from "@/lib/github/errors";
import { errorResponse } from "@/lib/github/http";
import { limit } from "@/lib/github/rateLimit";
import { loadFile } from "@/lib/github/loadFile";
import { getServerContext } from "@/lib/github/server";

export async function GET(request: Request) {
  // Read outside the try: see the note in api/repo/route.ts.
  const params = new URL(request.url).searchParams;
  try {
    limit(request, "file");
    const repo = params.get("repo");
    const path = params.get("path");
    if (!repo || !path) throw new RepoError("INVALID_PARAM", "Both `repo` and `path` are required.");

    const body = await loadFile(repo, path, { api: getServerContext().api });
    // A commit SHA and path never change, so the browser may keep this forever.
    return Response.json(body, { headers: { "Cache-Control": "public, max-age=31536000, immutable" } });
  } catch (e) {
    return errorResponse(e);
  }
}
