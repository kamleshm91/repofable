"use client";

import { useWorldStore } from "@/store/world";
import type { RepoModel } from "@/types";
import { QUALITIES, isQuality } from "@/world/quality";
import { useState } from "react";
import { FEEDBACK_URL } from "./config";
import { useBranches } from "./useBranches";

interface HudProps {
  repo: RepoModel;
  cached: boolean;
  showStats: boolean;
  onBack: () => void;
  onSwitchBranch: (ref: string) => void;
  scan: ScanUi;
  onScan: () => void;
  /** Walk mode has its own controls hint, so the orbit hint is hidden. */
  walk?: boolean;
}

export type ScanUi = { status: "idle" } | { status: "running" } | { status: "done"; files: number; links: number } | { status: "error"; message: string };

export function Hud({ repo, cached, showStats, onBack, onSwitchBranch, scan, onScan, walk }: HudProps) {
  const fps = useWorldStore((s) => s.fps);
  const quality = useWorldStore((s) => s.quality);
  const setQuality = useWorldStore((s) => s.setQuality);
  const showDeps = useWorldStore((s) => s.showDeps);
  const setShowDeps = useWorldStore((s) => s.setShowDeps);
  const night = useWorldStore((s) => s.night);
  const setNight = useWorldStore((s) => s.setNight);
  const cycle = useWorldStore((s) => s.cycle);
  const setCycle = useWorldStore((s) => s.setCycle);
  const walking = useWorldStore((s) => s.walk.mode);
  const { stats } = repo;
  const [picking, setPicking] = useState(false);
  const branches = useBranches(repo.source.url, picking, 0);
  const options = branches?.branches.includes(repo.source.ref) || !branches ? (branches?.branches ?? [repo.source.ref]) : [repo.source.ref, ...branches.branches];
  return (
    <>
      <div className="pointer-events-none absolute left-4 top-4 z-10 flex flex-col gap-1">
        <div className="pointer-events-auto flex items-center gap-3 rounded-xl bg-white/90 px-4 py-2 text-slate-900 shadow">
          <button type="button" onClick={onBack} className="rounded-md px-2 py-1 text-sm text-slate-600 hover:bg-slate-100">
            ← New town
          </button>
          <div>
            <div className="font-semibold text-slate-900" data-testid="repo-name">
              {repo.source.owner}/{repo.source.name}
            </div>
            <div className="text-xs text-slate-500">
              <label className="sr-only" htmlFor="branch-select">
                Branch
              </label>
              <select
                id="branch-select"
                data-testid="branch-select"
                value={repo.source.ref}
                onFocus={() => setPicking(true)}
                onMouseDown={() => setPicking(true)}
                onChange={(e) => onSwitchBranch(e.target.value)}
                className="max-w-40 rounded border border-slate-200 bg-white px-1 py-0.5 text-xs text-slate-700"
              >
                {options.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
              @{repo.source.sha.slice(0, 7)} · {stats.fileCount.toLocaleString("en-US")} files · {stats.folderCount.toLocaleString("en-US")} folders
              {cached ? " · cached" : ""}
            </div>
          </div>
        </div>
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl bg-white/90 px-3 py-1.5 text-xs text-slate-900 shadow">
          {scan.status === "done" ? (
            <>
              <span data-testid="scan-done" className="text-slate-600">
                Scanned {scan.files.toLocaleString("en-US")} files · {scan.links.toLocaleString("en-US")} links
              </span>
              <label className="flex items-center gap-1 text-slate-700">
                <input type="checkbox" data-testid="show-deps" checked={showDeps} onChange={(e) => setShowDeps(e.target.checked)} />
                Show all dependencies
              </label>
            </>
          ) : (
            <button type="button" data-testid="scan-button" disabled={scan.status === "running"} onClick={onScan} className="rounded bg-sky-600 px-2 py-1 font-medium text-white hover:bg-sky-700 disabled:opacity-60">
              {scan.status === "running" ? "Scanning…" : "🔍 Deep scan"}
            </button>
          )}
          {scan.status === "idle" && <span className="text-slate-500">exact sizes and import links</span>}
          {scan.status === "error" && (
            <span role="alert" className="text-red-700">
              {scan.message}
            </span>
          )}
        </div>
        {stats.truncated && (
          <div className="pointer-events-auto max-w-sm rounded-lg bg-amber-100/95 px-3 py-2 text-xs text-amber-900 shadow" role="note">
            Large repository: the town shows the most important files and groups the rest into collections.
          </div>
        )}
      </div>
      {!walk && (
        <div className="pointer-events-none absolute bottom-4 left-4 z-10 rounded-lg bg-white/80 px-3 py-1.5 text-xs text-slate-600">
          Drag to pan · right-drag to rotate · scroll to zoom
        </div>
      )}
      {FEEDBACK_URL && (
        <a href={FEEDBACK_URL} target="_blank" rel="noreferrer" className="pointer-events-auto absolute right-4 top-24 z-10 hidden rounded-lg bg-white/80 px-2 py-1 text-xs text-slate-600 hover:bg-white md:block">
          Feedback
        </a>
      )}
      <button
        type="button"
        aria-pressed={night}
        data-testid="night-toggle"
        onClick={() => {
          // Picking a time by hand stops the clock.
          setCycle(false);
          setNight(!night);
        }}
        className="pointer-events-auto absolute bottom-4 right-44 z-10 hidden rounded-lg bg-white/80 px-2 py-1 text-xs text-slate-700 hover:bg-white md:block"
      >
        {night ? "☀ Day" : "🌙 Night"}
      </button>
      {walking && (
        <button
          type="button"
          aria-pressed={cycle}
          data-testid="cycle-toggle"
          onClick={() => setCycle(!cycle)}
          className="pointer-events-auto absolute bottom-4 right-64 z-10 hidden rounded-lg bg-white/80 px-2 py-1 text-xs text-slate-700 hover:bg-white md:block"
        >
          {cycle ? "⏸ Day cycle on" : "⏵ Day cycle off"}
        </button>
      )}
      <label className="pointer-events-auto absolute bottom-4 right-4 z-10 hidden items-center gap-1 rounded-lg bg-white/80 px-2 py-1 text-xs text-slate-600 md:flex">
        Quality
        <select
          aria-label="Graphics quality"
          value={quality}
          onChange={(e) => isQuality(e.target.value) && setQuality(e.target.value, true)}
          className="rounded bg-transparent"
        >
          {QUALITIES.map((q) => (
            <option key={q} value={q}>
              {q}
            </option>
          ))}
        </select>
      </label>
      {showStats && (
        <div className="absolute right-4 top-4 z-10 rounded bg-black/70 px-2 py-1 font-mono text-xs text-white" data-testid="fps">
          {fps ?? "…"} fps · {repo.stats.fileCount} files
        </div>
      )}
    </>
  );
}
