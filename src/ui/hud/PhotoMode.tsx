"use client";

import { useEffect, useRef, useState } from "react";
import { useWorldStore } from "@/store/world";
import type { RepoModel } from "@/types";
import { snapshot } from "@/world/snapshot";

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);

/**
 * Photo mode (P): hides the HUD, frees the camera (drag to look, WASD and Q/E to fly, wheel for zoom), turns on depth of field
 * and a time-of-day slider, and saves the frame as a PNG. It switches to the high tier while on (depth of field lives there) and restores the tier on exit.
 */
export function PhotoMode({ repo }: { repo: RepoModel }) {
  const on = useWorldStore((s) => s.photo.on);
  const hour = useWorldStore((s) => s.photo.hour);
  const dof = useWorldStore((s) => s.photo.dof);
  const before = useRef<{ q: ReturnType<typeof useWorldStore.getState>["quality"]; locked: boolean } | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useWorldStore.getState();
      if (e.code === "KeyP" && !typing(e.target) && !st.ui.pause && !st.ui.palette) {
        e.preventDefault();
        st.setPhoto({ on: !st.photo.on });
      } else if (e.key === "Escape" && st.photo.on) {
        e.stopImmediatePropagation();
        st.setPhoto({ on: false });
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  useEffect(() => {
    const st = useWorldStore.getState();
    if (on && !before.current) {
      before.current = { q: st.quality, locked: st.qualityLocked };
      st.setQuality("high", true);
      if (st.photo.hour === null) st.setPhoto({ hour: 16.5 }); // golden hour is the default look
    } else if (!on && before.current) {
      st.setQuality(before.current.q, before.current.locked);
      before.current = null;
      st.setPhoto({ hour: null });
    }
  }, [on]);

  if (!on) return null;
  const save = async () => {
    const blob = await snapshot.capture?.();
    if (!blob) return setNote("Could not capture the view");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `repofable-${repo.source.owner}-${repo.source.name}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setNote("Saved");
    setTimeout(() => setNote(""), 2000);
  };
  const set = useWorldStore.getState().setPhoto;
  return (
    <div data-testid="photo-bar" className="pointer-events-auto absolute bottom-6 left-1/2 z-30 flex w-[min(640px,calc(100vw-48px))] -translate-x-1/2 flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-2xl bg-slate-900/80 px-4 py-2.5 text-xs text-white shadow-lg backdrop-blur">
      <label className="flex items-center gap-2">
        Time {String(Math.floor(hour ?? 12)).padStart(2, "0")}:{String(Math.round(((hour ?? 12) % 1) * 60)).padStart(2, "0")}
        <input aria-label="Time of day" type="range" min={0} max={24} step={0.25} value={hour ?? 12} onChange={(e) => set({ hour: Number(e.target.value) })} className="w-32" />
      </label>
      <label className="flex items-center gap-2">
        Depth of field
        <input aria-label="Depth of field" type="range" min={0} max={8} step={0.5} value={dof} onChange={(e) => set({ dof: Number(e.target.value) })} className="w-24" />
      </label>
      <button type="button" onClick={save} data-testid="photo-save" className="rounded-full bg-amber-400 px-4 py-1.5 font-semibold text-slate-900">
        Save PNG
      </button>
      <button type="button" onClick={() => set({ on: false })} className="rounded-full border border-white/40 px-3 py-1.5">
        Exit (Esc)
      </button>
      {note && <span role="status">{note}</span>}
    </div>
  );
}
