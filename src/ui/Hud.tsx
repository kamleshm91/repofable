"use client";

import { useWorldStore } from "@/store/world";
import type { RepoModel } from "@/types";

export type ScanUi = { status: "idle" } | { status: "running" } | { status: "done"; files: number; links: number } | { status: "error"; message: string };

/** The default screen has no panels any more (see `hud/GameHud.tsx`); this is only the debug frame counter shown with ?stats=1, bottom right. */
export function Hud({ repo, showStats }: { repo: RepoModel; showStats: boolean }) {
  const fps = useWorldStore((s) => s.fps);
  if (!showStats) return null;
  return (
    <div className="absolute bottom-6 right-6 z-10 rounded bg-black/70 px-2 py-1 font-mono text-xs text-white" data-testid="fps">
      {fps ?? "…"} fps · {repo.stats.fileCount} files
    </div>
  );
}
