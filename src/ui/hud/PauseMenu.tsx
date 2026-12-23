"use client";

import { useEffect, useRef, useState } from "react";
import { useWorldStore } from "@/store/world";
import type { RepoModel } from "@/types";
import { QUALITIES, isQuality } from "@/world/quality";
import { sound, setSound } from "@/world/walk/sound";
import { FEEDBACK_URL } from "../config";
import type { ScanUi } from "../Hud";
import { useBranches } from "../useBranches";

type Tab = "repo" | "settings" | "controls";
const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);

const CONTROLS: Array<[string, string]> = [
  ["W A S D / arrows", "Walk (Shift runs, Space jumps)"],
  ["Mouse", "Click the scene to look around; Esc lets go"],
  ["Wheel", "Camera zoom; scroll all the way in for first person"],
  ["F", "Use: open a door, sit on a bench, hop on or off the trike"],
  ["W A S D / Shift / B", "On the trike: pedal and steer / push to top speed / ring the bell"],
  ["F3", "Vehicle debug overlay"],
  ["M", "Town map: click to set a marker or teleport"],
  ["V", "Camera: third person, first person, aerial"],
  ["H / C", "Wave / sit down"],
  ["/", "Search files and folders"],
  ["P", "Photo mode"],
  ["Esc", "Close, climb out, then this menu"],
  ["?", "These controls"],
];

const ROW = "flex items-center justify-between gap-4 py-1.5";
const BTN = "rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-slate-100";

interface Props {
  repo: RepoModel;
  cached: boolean;
  onBack: () => void;
  onSwitchBranch: (ref: string) => void;
  scan: ScanUi;
  onScan: () => void;
  walk: boolean;
}

/** Everything that is not the game itself: repository info and deep scan, settings, controls, photo mode, share link. Opens with Esc. */
export function PauseMenu({ repo, cached, onBack, onSwitchBranch, scan, onScan, walk }: Props) {
  const open = useWorldStore((s) => s.ui.pause);
  const [tab, setTab] = useState<Tab>("repo");
  const resume = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useWorldStore.getState();
      if (e.key === "Escape" && st.ui.pause) {
        e.stopImmediatePropagation();
        st.setUi({ pause: false });
      } else if (e.key === "?" && !typing(e.target) && !st.photo.on && !st.ui.palette) {
        setTab("controls");
        st.setUi({ pause: !st.ui.pause });
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  useEffect(() => {
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      resume.current?.focus();
    }
  }, [open]);

  const quality = useWorldStore((s) => s.quality);
  const setQuality = useWorldStore((s) => s.setQuality);
  const cycle = useWorldStore((s) => s.cycle);
  const setCycle = useWorldStore((s) => s.setCycle);
  const night = useWorldStore((s) => s.night);
  const setNight = useWorldStore((s) => s.setNight);
  const noon = useWorldStore((s) => s.noon);
  const setNoon = useWorldStore((s) => s.setNoon);
  const showDeps = useWorldStore((s) => s.showDeps);
  const setShowDeps = useWorldStore((s) => s.setShowDeps);
  const aerial = useWorldStore((s) => s.walk.aerial);
  const view = useWorldStore((s) => s.walk.view);
  const [soundOn, setSoundOn] = useState(sound.enabled);
  const [note, setNote] = useState("");
  const [picking, setPicking] = useState(false);
  const branches = useBranches(repo.source.url, picking, 0);
  if (!open) return null;
  const close = () => useWorldStore.getState().setUi({ pause: false });
  const options = branches?.branches.includes(repo.source.ref) || !branches ? (branches?.branches ?? [repo.source.ref]) : [repo.source.ref, ...branches.branches];
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setNote("Link copied");
    } catch {
      setNote("Copy the address bar to share");
    }
  };
  const { stats } = repo;
  return (
    <div role="dialog" aria-modal="true" aria-label="Menu" data-testid="pause-menu" className="absolute inset-0 z-40 grid place-items-center bg-slate-900/45 p-4" onClick={close}>
      <div className="flex max-h-[min(640px,100%)] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <h2 className="text-lg font-semibold">
            {repo.source.owner}/{repo.source.name}
          </h2>
          <button ref={resume} type="button" onClick={close} className="rounded-full bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white">
            Resume
          </button>
        </div>
        <div role="tablist" className="flex gap-1 border-b border-slate-200 px-3 pt-2">
          {(["repo", "settings", "controls"] as Tab[]).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-t-lg px-3 py-1.5 text-sm font-medium ${tab === t ? "bg-slate-100 text-slate-900" : "text-slate-500"}`}>
              {t === "repo" ? "Repository" : t === "settings" ? "Settings" : "Controls"}
            </button>
          ))}
        </div>
        <div className="overflow-auto px-5 py-3 text-sm">
          {tab === "repo" && (
            <div className="divide-y divide-slate-100">
              <div className={ROW}>
                <span>Branch</span>
                <select data-testid="branch-select" aria-label="Branch" value={repo.source.ref} onFocus={() => setPicking(true)} onMouseDown={() => setPicking(true)} onChange={(e) => onSwitchBranch(e.target.value)} className="max-w-48 rounded border border-slate-300 bg-white px-2 py-1">
                  {options.map((b) => (
                    <option key={b}>{b}</option>
                  ))}
                </select>
              </div>
              <div className={ROW}>
                <span>Snapshot</span>
                <span className="text-slate-600">
                  @{repo.source.sha.slice(0, 7)}
                  {cached ? " · cached" : ""}
                </span>
              </div>
              <div className={ROW}>
                <span>Size</span>
                <span className="text-slate-600">
                  {stats.fileCount.toLocaleString("en-US")} files · {stats.folderCount.toLocaleString("en-US")} folders
                </span>
              </div>
              {stats.truncated && <p className="py-2 text-xs text-amber-800">Large repository: the town shows the most important files and groups the rest into collections.</p>}
              <div className={ROW}>
                <span>
                  Deep scan <span className="text-xs text-slate-500">(exact sizes and import links)</span>
                </span>
                {scan.status === "done" ? (
                  <span data-testid="scan-done" className="text-slate-600">
                    {scan.files.toLocaleString("en-US")} files · {scan.links.toLocaleString("en-US")} links
                  </span>
                ) : (
                  <button type="button" data-testid="scan-button" disabled={scan.status === "running"} onClick={onScan} className="rounded-full bg-sky-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60">
                    {scan.status === "running" ? "Scanning…" : "Run scan"}
                  </button>
                )}
              </div>
              {scan.status === "error" && (
                <p role="alert" className="py-2 text-red-700">
                  {scan.message}
                </p>
              )}
              {scan.status === "done" && (
                <label className={ROW}>
                  Show all dependencies
                  <input type="checkbox" data-testid="show-deps" checked={showDeps} onChange={(e) => setShowDeps(e.target.checked)} />
                </label>
              )}
            </div>
          )}
          {tab === "settings" && (
            <div className="divide-y divide-slate-100">
              <label className={ROW}>
                Graphics quality
                <select aria-label="Graphics quality" value={quality} onChange={(e) => isQuality(e.target.value) && setQuality(e.target.value, true)} className="rounded border border-slate-300 bg-white px-2 py-1">
                  {QUALITIES.map((q) => (
                    <option key={q}>{q}</option>
                  ))}
                </select>
              </label>
              <label className={ROW}>
                Day cycle
                <input type="checkbox" data-testid="cycle-toggle" checked={cycle} onChange={(e) => setCycle(e.target.checked)} />
              </label>
              <label className={ROW}>
                Day mode (full daylight, sun at its peak)
                <input type="checkbox" data-testid="noon-toggle" checked={noon} onChange={(e) => setNoon(e.target.checked)} />
              </label>
              <label className={ROW}>
                Night (when the cycle is off)
                <input
                  type="checkbox"
                  data-testid="night-toggle"
                  checked={night}
                  onChange={(e) => {
                    setCycle(false);
                    setNight(e.target.checked);
                  }}
                />
              </label>
              <label className={ROW}>
                Sound
                <input
                  type="checkbox"
                  checked={soundOn}
                  onChange={(e) => {
                    setSound(e.target.checked);
                    setSoundOn(e.target.checked);
                  }}
                />
              </label>
              {walk && (
                <label className={ROW}>
                  Camera (V)
                  <select
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900"
                    value={aerial ? "aerial" : view}
                    onChange={(e) => useWorldStore.getState().setWalk(e.target.value === "aerial" ? { aerial: true, view: "third" } : { aerial: false, view: e.target.value as "third" | "first" })}
                  >
                    <option value="third">Third person</option>
                    <option value="first">First person</option>
                    <option value="aerial">Aerial</option>
                  </select>
                </label>
              )}
            </div>
          )}
          {tab === "controls" && (
            <dl className="space-y-1.5">
              {CONTROLS.map(([k, v]) => (
                <div key={k} className="flex gap-3">
                  <dt className="w-36 shrink-0 font-mono text-xs font-semibold">{k}</dt>
                  <dd className="text-slate-600">{v}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-5 py-3">
          <button
            type="button"
            data-testid="photo-button"
            className={BTN}
            onClick={() => {
              close();
              useWorldStore.getState().setPhoto({ on: true });
            }}
          >
            📷 Photo mode (P)
          </button>
          <button type="button" onClick={copyLink} className={BTN}>
            Share link
          </button>
          <button type="button" onClick={onBack} className={BTN}>
            ← New town
          </button>
          {FEEDBACK_URL && (
            <a href={FEEDBACK_URL} target="_blank" rel="noreferrer" className="text-xs text-slate-500 underline">
              Feedback
            </a>
          )}
          {note && <span role="status" className="text-xs text-slate-600">{note}</span>}
        </div>
      </div>
    </div>
  );
}
