"use client";

import { fitBuildingsToStreets } from "@/world/walk/buildingFit";
import { VehicleDebug } from "./hud/VehicleDebug";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { RepoLoadFailure, describeFailure, fetchRepo, fetchScan } from "@/lib/client/fetchRepo";
import { applyScan, buildDependencyGraph } from "@/lib/model/applyScan";
import { hash32, layoutRepo } from "@/lib/layout";
import { useWorldStore } from "@/store/world";
import type { LayoutModel, RepoModel } from "@/types";
import { isQuality, pickInitialQuality } from "@/world/quality";
import { buildNav, focusFromParam, focusToParam } from "@/world/navigation";
import { buildTownIndex } from "@/world/townIndex";
import { CodePanel } from "./CodePanel";
import { DependencyCard } from "./DependencyCard";
import { Hud, type ScanUi } from "./Hud";
import { Landing } from "./Landing";
import { useEscapeUp } from "./Navigation";
import { CommandPalette } from "./hud/CommandPalette";
import { GameHud } from "./hud/GameHud";
import { PauseMenu } from "./hud/PauseMenu";
import { PhotoMode } from "./hud/PhotoMode";
import { SceneBoundary } from "./SceneBoundary";
import { Tooltip } from "./Tooltip";
import { MapOverlay } from "./MapOverlay";
import { Minimap } from "./Minimap";
import { ShopMenu } from "./ShopMenu";
import { WalkOverlay } from "./WalkOverlay";
import { CoastTownLoader, TownLoader, VillageLoader, WalkLoader } from "./TownLoader";

type State =
  | { phase: "idle"; url: string; ref: string; error: string | null }
  | { phase: "loading"; url: string; ref: string | null; stage: "fetching" | "building" }
  | { phase: "ready"; url: string; ref: string | null; repo: RepoModel; layout: LayoutModel; cached: boolean };

type Action =
  | { type: "start"; url: string; ref: string | null }
  | { type: "building" }
  | { type: "ready"; repo: RepoModel; layout: LayoutModel; cached: boolean }
  | { type: "rescanned"; repo: RepoModel; layout: LayoutModel }
  | { type: "fail"; message: string }
  | { type: "reset"; url?: string };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "start":
      return { phase: "loading", url: action.url, ref: action.ref, stage: "fetching" };
    case "building":
      return state.phase === "loading" ? { ...state, stage: "building" } : state;
    case "ready":
      return { phase: "ready", url: state.url, ref: state.phase === "loading" ? state.ref : null, repo: action.repo, layout: action.layout, cached: action.cached };
    case "rescanned":
      return state.phase === "ready" ? { ...state, repo: action.repo, layout: action.layout } : state;
    case "fail":
      return { phase: "idle", url: state.url, ref: state.phase === "loading" ? (state.ref ?? "") : "", error: action.message };
    case "reset":
      return { phase: "idle", url: action.url ?? "", ref: "", error: null };
  }
}

const paint = () => new Promise<void>((resolve) => setTimeout(resolve, 16));

function readParams() {
  const p = new URLSearchParams(window.location.search);
  return { repo: p.get("repo"), ref: p.get("ref"), stats: p.get("stats") === "1", debug: p.get("debug") === "1", walk: p.get("walk") === "1", village: p.get("village") === "1", town: p.get("town") === "1", quality: p.get("quality"), models: p.get("models") };
}

export function Explorer() {
  const [state, dispatch] = useReducer(reducer, { phase: "idle", url: "", ref: "", error: null } as State);
  const abort = useRef<AbortController | null>(null);
  const scanAbort = useRef<AbortController | null>(null);
  const [scanUi, setScanUi] = useState<ScanUi>({ status: "idle" });

  const load = useCallback(async (url: string, ref: string | null) => {
    abort.current?.abort();
    scanAbort.current?.abort();
    setScanUi({ status: "idle" });
    const controller = new AbortController();
    abort.current = controller;
    dispatch({ type: "start", url, ref });
    try {
      const { repo, cached } = await fetchRepo(url, { ref, signal: controller.signal });
      dispatch({ type: "building" });
      await paint(); // lets the "building" message render before the layout blocks the main thread
      if (controller.signal.aborted) return;
      const layout = layoutRepo(repo, { aspect: window.innerWidth / Math.max(1, window.innerHeight) });
      fitBuildingsToStreets(layout);
      useWorldStore.getState().reset();
      useWorldStore.getState().setNav(buildNav(layout, `${repo.source.owner}/${repo.source.name}`));
      // ?debug=1 only: lets a test compare two loads of the same repo without comparing pixels.
      if (readParams().debug) {
        const w = window as unknown as { __layoutHash?: number; __world?: typeof useWorldStore };
        w.__layoutHash = hash32(JSON.stringify(layout));
        w.__world = useWorldStore;
      }
      dispatch({ type: "ready", repo, layout, cached });
      // A shared link also restores where the visitor was looking.
      const focus = focusFromParam(new URLSearchParams(window.location.search).get("f"));
      if (focus) useWorldStore.getState().focusOn(focus);
    } catch (e) {
      if (controller.signal.aborted) return;
      dispatch({ type: "fail", message: e instanceof RepoLoadFailure ? describeFailure(e) : "Something went wrong while building the town." });
    }
  }, []);

  const submit = useCallback(
    (url: string, ref?: string | null) => {
      const next = new URL(window.location.href);
      next.searchParams.set("repo", url);
      if (ref) next.searchParams.set("ref", ref);
      else next.searchParams.delete("ref");
      next.searchParams.delete("f");
      window.history.pushState(null, "", next);
      void load(url, ref ?? null);
    },
    [load],
  );

  // The deep scan runs on the server; the town stays usable meanwhile, and the new town replaces the old one when it arrives.
  const scan = useCallback(async (repo: RepoModel) => {
    scanAbort.current?.abort();
    const controller = new AbortController();
    scanAbort.current = controller;
    setScanUi({ status: "running" });
    try {
      const result = await fetchScan(repo.source.url, { ref: repo.source.ref, signal: controller.signal });
      const scanned = applyScan(repo, result);
      if (!scanned) throw new RepoLoadFailure("UPSTREAM_ERROR", "The scan was for a different version of the repository. Please try again.");
      await paint();
      if (controller.signal.aborted) return;
      const layout = layoutRepo(scanned, { aspect: window.innerWidth / Math.max(1, window.innerHeight) });
      fitBuildingsToStreets(layout);
      const store = useWorldStore.getState();
      const before = store.focus;
      store.setNav(buildNav(layout, `${scanned.source.owner}/${scanned.source.name}`));
      const graph = buildDependencyGraph(scanned);
      store.setDeps(graph);
      store.focusOn(before); // ignored if that target no longer exists
      dispatch({ type: "rescanned", repo: scanned, layout });
      setScanUi({ status: "done", files: result.scannedFiles, links: graph.edgeCount });
    } catch (e) {
      if (controller.signal.aborted) return;
      setScanUi({ status: "error", message: e instanceof RepoLoadFailure ? describeFailure(e) : "The deep scan failed." });
    }
  }, []);

  const back = useCallback(() => {
    abort.current?.abort();
    scanAbort.current?.abort();
    const next = new URL(window.location.href);
    next.searchParams.delete("repo");
    next.searchParams.delete("ref");
    next.searchParams.delete("f");
    window.history.pushState(null, "", next);
    useWorldStore.getState().reset();
    dispatch({ type: "reset" });
  }, []);

  // Opening ?repo=... (reload, shared link, back/forward) rebuilds the same town.
  useEffect(() => {
    const sync = () => {
      const { repo, ref } = readParams();
      if (repo) void load(repo, ref);
      else {
        abort.current?.abort();
        dispatch({ type: "reset" });
      }
    };
    useWorldStore.getState().setReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    // The tier is chosen once per visit: from ?quality=, else from the device. The frame-rate governor may lower it later.
    const { quality, models } = readParams();
    useWorldStore.getState().setBuildingModels(models === "box" ? "box" : "kit");
    if (isQuality(quality)) useWorldStore.getState().setQuality(quality, true);
    else useWorldStore.getState().setQuality(pickInitialQuality({ width: window.innerWidth, touch: navigator.maxTouchPoints > 0, cores: navigator.hardwareConcurrency || 4 }), false);
    sync();
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      abort.current?.abort();
      scanAbort.current?.abort();
    };
  }, [load]);

  // Keep the address in step with focus and time, so "share" is just the address (Phase 10: restores repo, time and focus).
  const ready = state.phase === "ready";
  useEffect(() => {
    if (!ready) return;
    let last = "";
    const write = () => {
      const s = useWorldStore.getState();
      const url = new URL(window.location.href);
      const f = focusToParam(s.focus);
      if (f) url.searchParams.set("f", f);
      else url.searchParams.delete("f");
      const next = url.toString();
      if (next === last || next === window.location.href) return;
      last = next;
      window.history.replaceState(null, "", url);
    };
    return useWorldStore.subscribe(write);
  }, [ready]);

  const entries = useMemo(() => (state.phase === "ready" ? buildTownIndex(state.repo, state.layout) : null), [state]);
  useEscapeUp();
  const flags = typeof window === "undefined" ? { stats: false, debug: false, walk: false, village: false, town: false } : readParams();

  // look-dev scene: ?town=1&scan=1 runs the deep scan once so the harbor has real imports to draw boats from
  const autoScanned = useRef<string | null>(null);
  useEffect(() => {
    if (!flags.town || state.phase !== "ready" || state.repo.deepScan) return;
    if (new URLSearchParams(window.location.search).get("scan") !== "1" || autoScanned.current === state.repo.id) return;
    autoScanned.current = state.repo.id;
    void scan(state.repo);
  }, [flags.town, state, scan]);

  if (state.phase === "idle") return <Landing key={state.url + state.ref + (state.error ?? "")} initialUrl={state.url} initialRef={state.ref} error={state.error} onSubmit={submit} />;

  if (state.phase === "loading") {
    return (
      <div role="status" className="flex h-full flex-col items-center justify-center gap-4 bg-sky-100 text-slate-700">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-emerald-600 border-t-transparent" />
        <p>{state.stage === "fetching" ? "Fetching repository…" : "Building the town…"}</p>
        <button type="button" onClick={back} className="rounded-md px-3 py-1 text-sm underline">
          Cancel
        </button>
      </div>
    );
  }

  if (flags.town) {
    return (
      <div className="relative h-full w-full">
        <SceneBoundary onBack={back}>
          <CoastTownLoader repo={state.repo} />
        </SceneBoundary>
      </div>
    );
  }

  if (flags.village) {
    return (
      <div className="relative h-full w-full">
        <SceneBoundary onBack={back}>
          <VillageLoader repo={state.repo} />
        </SceneBoundary>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <div role="img" aria-label={`3D town of ${state.repo.source.owner}/${state.repo.source.name}: ${state.repo.stats.fileCount} files in ${state.repo.stats.folderCount} folders. Use the search box to move around with the keyboard.`} className="h-full w-full">
        <SceneBoundary onBack={back}>
          {flags.walk ? (
            <WalkLoader repo={state.repo} layout={state.layout} entries={entries!} showStats={flags.stats} debug={flags.debug} />
          ) : (
            <TownLoader repo={state.repo} layout={state.layout} entries={entries!} showStats={flags.stats} debug={flags.debug} />
          )}
        </SceneBoundary>
      </div>
      {flags.walk && (
        <>
          <Minimap layout={state.layout} />
          <MapOverlay layout={state.layout} />
          <WalkOverlay />
          <ShopMenu repo={state.repo} />
        </>
      )}
      {state.layout.lots.length === 0 && (
        <div role="status" className="pointer-events-none absolute inset-x-0 top-1/3 z-10 mx-auto w-fit max-w-sm rounded-xl bg-white/95 px-5 py-4 text-center text-sm text-slate-700 shadow">
          This repository has no files the town can show yet (it may be empty, or hold only binary or generated files).
        </div>
      )}
      <Hud repo={state.repo} showStats={flags.stats} />
      <GameHud walk={flags.walk} />
      <VehicleDebug walk={flags.walk} />
      <PauseMenu repo={state.repo} cached={state.cached} onBack={back} onSwitchBranch={(ref) => submit(state.url, ref)} scan={scanUi} onScan={() => void scan(state.repo)} walk={flags.walk} />
      <CommandPalette entries={entries!} />
      <PhotoMode repo={state.repo} />
      <DependencyCard entries={entries!} />
      <Tooltip entries={entries!} />
      <CodePanel repo={state.repo} entries={entries!} />
    </div>
  );
}
