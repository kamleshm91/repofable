"use client";

import { useState } from "react";
import type { RepoModel } from "@/types";
import { snapshot } from "@/world/snapshot";

const BUTTON = "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 shadow hover:bg-slate-100";

/** Share link (copies the address, which carries the view) and Save PNG (renders the scene once more and downloads it). */
export function ShareBar({ repo }: { repo: RepoModel }) {
  const [note, setNote] = useState("");
  const flash = (text: string) => {
    setNote(text);
    window.setTimeout(() => setNote(""), 2500);
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      flash("Link copied");
    } catch {
      flash("Copy the address bar to share");
    }
  };
  const savePng = async () => {
    const blob = await snapshot.capture?.();
    if (!blob) return flash("Could not capture the view");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `repofable-${repo.source.owner}-${repo.source.name}.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="pointer-events-auto absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 gap-2">
      <button type="button" onClick={copyLink} className={BUTTON}>
        Share link
      </button>
      <button type="button" onClick={savePng} className={BUTTON}>
        Save PNG
      </button>
      {note && <span className="self-center rounded bg-black/70 px-2 py-1 text-xs text-white">{note}</span>}
    </div>
  );
}
