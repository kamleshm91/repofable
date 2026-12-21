"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchFile } from "@/lib/client/fetchFile";
import { FileCache } from "@/lib/client/fetchFile";
import { RepoLoadFailure, describeFailure } from "@/lib/client/fetchRepo";
import type { Language } from "@/types";
import { inspectFile, type Inspection } from "./inspection";

/** Files already opened this session. A commit's files never change, so nothing here goes stale. */
const inspections = new FileCache<Inspection>();

export type InspectionState = { status: "loading" } | { status: "error"; message: string; code: string } | { status: "ready"; inspection: Inspection };

export interface InspectTarget {
  repoId: string;
  id: string;
  path: string;
  language: Language;
}

/**
 * Loads and parses one file, shared by the code panel and the interior so a file is fetched once.
 * Pass `null` for nothing to load. The caller keys the component by file id, so state starts fresh per file.
 */
export function useInspection(target: InspectTarget | null): { state: InspectionState; retry: () => void } {
  const [state, setState] = useState<InspectionState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const id = target?.id;
  const repoId = target?.repoId;
  const path = target?.path;
  const language = target?.language;

  useEffect(() => {
    if (!id || !repoId || !path || !language) return;
    let cancelled = false;
    inspections.get(id, () => inspectFile(repoId, { id, path, language }, { fetchFile: (r, p) => fetchFile(r, p) })).then(
      (inspection) => {
        if (!cancelled) setState({ status: "ready", inspection });
      },
      (e: unknown) => {
        if (cancelled) return;
        const failure = e instanceof RepoLoadFailure ? e : null;
        setState({ status: "error", code: failure?.code ?? "INTERNAL", message: failure ? describeFailure(failure) : "Could not open this file." });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, repoId, path, language, attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((a) => a + 1);
  }, []);
  return { state, retry };
}
