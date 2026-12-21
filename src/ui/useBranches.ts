"use client";

import { useEffect, useState } from "react";
import { fetchBranches } from "@/lib/client/fetchRepo";
import { parseRepoUrl } from "@/lib/github/url";
import type { BranchesResponse } from "@/types";

/**
 * Branch names for a repository URL, fetched once the URL parses (debounced while typing).
 * `enabled` lets the HUD defer the request until its picker is opened. Failures leave the list
 * empty: the pickers still accept a typed ref, so a failed lookup never blocks building a town.
 */
export function useBranches(url: string, enabled = true, debounceMs = 400): BranchesResponse | null {
  const [result, setResult] = useState<{ key: string; data: BranchesResponse } | null>(null);
  let key: string | null = null;
  try {
    const p = parseRepoUrl(url);
    key = `${p.owner}/${p.name}`.toLowerCase();
  } catch {
    key = null;
  }
  useEffect(() => {
    if (!enabled || !key) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchBranches(url, { signal: controller.signal }).then(
        (data) => setResult({ key: key, data }),
        () => {},
      );
    }, debounceMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, key, enabled, debounceMs]);
  return result && result.key === key ? result.data : null;
}
