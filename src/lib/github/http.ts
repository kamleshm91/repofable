import type { ApiErrorBody } from "@/types";
import { RepoError } from "./errors";

export function errorResponse(e: unknown): Response {
  if (e instanceof RepoError) {
    const body: ApiErrorBody = {
      error: { code: e.code, message: e.message, retryAfterSeconds: e.retryAfterSeconds },
    };
    const headers = new Headers({ "Cache-Control": "no-store" });
    if (e.retryAfterSeconds) headers.set("Retry-After", String(e.retryAfterSeconds));
    return Response.json(body, { status: e.status, headers });
  }
  // Next.js control-flow errors (prerender bail-outs, redirects) carry a `digest` and must propagate.
  if (typeof e === "object" && e !== null && typeof (e as { digest?: unknown }).digest === "string") throw e;
  // Unknown failures are logged server-side; details are not leaked to the client.
  console.error("Unhandled API error:", e);
  const body: ApiErrorBody = { error: { code: "INTERNAL", message: "Something went wrong on our side." } };
  return Response.json(body, { status: 500, headers: { "Cache-Control": "no-store" } });
}
