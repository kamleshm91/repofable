"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RepoLoadFailure, describeFailure, fetchHistory } from "@/lib/client/fetchRepo";
import { useWorldStore } from "@/store/world";
import type { RepoModel } from "@/types";
import { fileOf } from "@/world/navigation";
import { snapshot } from "@/world/snapshot";

/** Commits per second at 1x. */
const BASE_RATE = 4;
const SPEEDS = [1, 2, 4, 8] as const;

function initialTime(): number | null {
  const raw = new URLSearchParams(window.location.search).get("t");
  if (raw === null || raw === "") return null; // Number(null) is 0, which would open the timeline on every page
  const t = Number(raw);
  return Number.isInteger(t) && t >= 0 ? t : null;
}

/** Time travel: a slider over the last commits, replay, a commit toast, and sharing (link and PNG). */
export function Timeline({ repo }: { repo: RepoModel }) {
  const history = useWorldStore((s) => s.history);
  const timeIndex = useWorldStore((s) => s.timeIndex);
  const setHistory = useWorldStore((s) => s.setHistory);
  const setTimeIndex = useWorldStore((s) => s.setTimeIndex);
  // While the code panel covers the right side (md and up), the bar centers over the visible town instead.
  const panelOpen = useWorldStore((s) => fileOf(s.focus) !== null);
  const [status, setStatus] = useState<"closed" | "loading" | "ready" | "error">("closed");
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(2);
  const [note, setNote] = useState("");
  const abort = useRef<AbortController | null>(null);

  const open = useCallback(
    async (wantedTime: number | null) => {
      setStatus("loading");
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      try {
        const h = await fetchHistory(repo.source.url, { ref: repo.source.ref, signal: controller.signal });
        if (controller.signal.aborted) return;
        setHistory(h);
        setTimeIndex(wantedTime === null ? Math.max(0, h.commits.length - 1) : Math.min(wantedTime, Math.max(0, h.commits.length - 1)));
        setStatus("ready");
      } catch (e) {
        if (controller.signal.aborted) return;
        setError(e instanceof RepoLoadFailure ? describeFailure(e) : "The history could not be loaded.");
        setStatus("error");
      }
    },
    [repo.source.url, repo.source.ref, setHistory, setTimeIndex],
  );

  // A shared link with ?t= opens the timeline at that commit.
  useEffect(() => {
    const t = initialTime();
    if (t !== null) {
      const id = window.setTimeout(() => void open(t), 0);
      return () => window.clearTimeout(id);
    }
  }, [open]);
  useEffect(() => () => {
    abort.current?.abort();
    useWorldStore.getState().setHistory(null);
  }, []);

  const count = history?.commits.length ?? 0;
  const last = Math.max(0, count - 1);
  const position = timeIndex ?? last;

  // Replay: one commit per tick, stopping (and returning to the present) at the end.
  useEffect(() => {
    if (!playing || count === 0) return;
    const id = window.setInterval(() => {
      const current = useWorldStore.getState().timeIndex ?? last;
      if (current >= last) {
        setPlaying(false);
        setTimeIndex(null);
      } else setTimeIndex(current + 1);
    }, 1000 / (BASE_RATE * speed));
    return () => window.clearInterval(id);
  }, [playing, speed, count, last, setTimeIndex]);

  const close = () => {
    setPlaying(false);
    setTimeIndex(null);
    setHistory(null);
    setStatus("closed");
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setNote("Link copied");
    } catch {
      setNote("Copy the address bar to share");
    }
    window.setTimeout(() => setNote(""), 2500);
  };
  const savePng = async () => {
    const blob = await snapshot.capture?.();
    if (!blob) return setNote("Could not capture the view");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `repofable-${repo.source.owner}-${repo.source.name}${history && timeIndex !== null ? `-c${timeIndex + 1}` : ""}.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const commit = history && timeIndex !== null ? history.commits[Math.min(timeIndex, last)] : undefined;
  const barClass = "pointer-events-auto absolute bottom-12 left-1/2 z-10 -translate-x-1/2";

  if (status === "closed") {
    return (
      <div className="pointer-events-auto absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 gap-2">
        <button type="button" data-testid="history-open" onClick={() => void open(null)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 shadow hover:bg-slate-100">
          ⏱ History
        </button>
        <button type="button" onClick={copyLink} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 shadow hover:bg-slate-100">
          Share link
        </button>
        <button type="button" onClick={savePng} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 shadow hover:bg-slate-100">
          Save PNG
        </button>
        {note && <span className="self-center rounded bg-black/70 px-2 py-1 text-xs text-white">{note}</span>}
      </div>
    );
  }
  if (status === "loading") {
    return (
      <div role="status" className={`${barClass} rounded-lg bg-white px-4 py-2 text-sm text-slate-900 shadow`}>
        Reading the commit history…
      </div>
    );
  }
  if (status === "error") {
    return (
      <div role="alert" className={`${barClass} flex items-center gap-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-800 shadow`}>
        {error}
        <button type="button" onClick={close} className="underline">
          Close
        </button>
      </div>
    );
  }
  return (
    <div className={`pointer-events-auto absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 flex-col gap-2 ${panelOpen ? "w-[min(720px,92vw)] md:left-[calc((100%-min(540px,48vw))/2)] md:w-[min(720px,calc(52vw-2rem))]" : "w-[min(720px,92vw)]"}`}>
      {commit && (
        <div data-testid="commit-toast" className="rounded-lg bg-white px-3 py-2 text-sm text-slate-900 shadow">
          <div className="font-medium text-slate-900">{commit.message || "(no message)"}</div>
          <div className="text-xs text-slate-500">
            {commit.author} · {commit.date.slice(0, 10)} · commit {position + 1} of {count} · +{commit.added.length} ~{commit.modified.length} −{commit.removed.length}
          </div>
        </div>
      )}
      <div className="flex items-center gap-3 rounded-xl bg-white px-3 py-2 text-slate-900 shadow">
        <button type="button" data-testid="history-play" onClick={() => (playing ? setPlaying(false) : (timeIndex === null && setTimeIndex(0), setPlaying(true)))} className="w-16 rounded bg-emerald-700 px-2 py-1 text-sm font-medium text-white hover:bg-emerald-800">
          {playing ? "Pause" : "Play"}
        </button>
        <input
          type="range"
          aria-label="Commit"
          data-testid="history-slider"
          min={0}
          max={last}
          value={position}
          onChange={(e) => {
            setPlaying(false);
            setTimeIndex(Number(e.target.value));
          }}
          className="flex-1"
        />
        <select aria-label="Replay speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value) as (typeof SPEEDS)[number])} className="rounded bg-transparent text-xs">
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>
        <button type="button" onClick={() => (setPlaying(false), setTimeIndex(null))} className="text-xs underline">
          Latest
        </button>
        <button type="button" onClick={copyLink} className="text-xs underline">
          Share
        </button>
        <button type="button" onClick={savePng} className="text-xs underline">
          PNG
        </button>
        <button type="button" onClick={close} aria-label="Close history" className="text-sm">
          ✕
        </button>
      </div>
      <div className="text-center text-xs font-medium text-slate-800">
        {history?.truncated ? `Showing the latest ${count} commits. ` : `${count} commits. `}
        Scaffolding = changed often lately · moss = untouched in this window · saplings = new
        {note && <span className="ml-2 rounded bg-black/70 px-2 py-0.5 text-white">{note}</span>}
      </div>
    </div>
  );
}
