import type { RepoErrorCode } from "@/types";

const HTTP_STATUS: Record<RepoErrorCode, number> = {
  INVALID_URL: 400,
  INVALID_PARAM: 400,
  NOT_FOUND: 404,
  PRIVATE_OR_MISSING: 404,
  RATE_LIMITED: 429,
  TOO_LARGE: 413,
  BINARY_FILE: 415,
  UPSTREAM_ERROR: 502,
  INTERNAL: 500,
};

/** Every failure the ingestion layer expects. Route handlers turn these into typed JSON errors. */
export class RepoError extends Error {
  readonly code: RepoErrorCode;
  readonly status: number;
  readonly retryAfterSeconds?: number;

  constructor(
    code: RepoErrorCode,
    message: string,
    opts: { retryAfterSeconds?: number } = {},
  ) {
    super(message);
    this.name = "RepoError";
    this.code = code;
    this.status = HTTP_STATUS[code];
    this.retryAfterSeconds = opts.retryAfterSeconds;
  }
}
