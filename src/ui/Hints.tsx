"use client";

import { useEffect, useState } from "react";
import { useWorldStore } from "@/store/world";

type Hint = "zoom" | "house" | "room";
const KEY = "repofable:hints";

const TEXT: Record<Hint, string> = {
  zoom: "Scroll to zoom and drag to look around. Click a district to dive in, or a house to read its code.",
  house: "This house is one file. Pick a function in the side panel, or click a room inside, to jump to its code.",
  room: "Each room is a function. Hover for details, click to see its code, and press Esc to climb back out.",
};

function seen(): Set<Hint> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]") as Hint[]);
  } catch {
    return new Set();
  }
}
function remember(h: Hint) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...seen(), h]));
  } catch {
    // Private mode: the hint simply shows again next visit.
  }
}

/** First-time hints, each shown once: the first look at the town, the first house, the first room. */
export function Hints() {
  const focus = useWorldStore((s) => s.focus);
  const interior = useWorldStore((s) => s.interior);
  const [dismissed, setDismissed] = useState<Set<Hint>>(() => new Set());
  const [alreadySeen, setAlreadySeen] = useState<Set<Hint>>(() => new Set(["zoom", "house", "room"] as Hint[])); // none until storage is read, so SSR and the first paint agree

  useEffect(() => {
    const id = window.setTimeout(() => setAlreadySeen(seen()), 0);
    return () => window.clearTimeout(id);
  }, []);

  const wanted: Hint = focus.kind === "room" || interior ? "room" : focus.kind === "building" ? "house" : "zoom";
  const show = !dismissed.has(wanted) && !alreadySeen.has(wanted);

  // Doing the thing the hint describes counts as having read it.
  useEffect(() => {
    if (wanted === "house" || wanted === "room") return;
    if (focus.kind !== "town") {
      remember("zoom");
    }
  }, [focus, wanted]);

  if (!show) return null;
  const dismiss = () => {
    remember(wanted);
    setDismissed((d) => new Set(d).add(wanted));
  };
  return (
    <div role="note" data-testid="hint" className="pointer-events-auto absolute left-1/2 top-28 z-20 flex max-w-md -translate-x-1/2 items-start gap-3 rounded-xl bg-slate-900/90 px-4 py-3 text-sm text-white shadow-lg">
      <span>{TEXT[wanted]}</span>
      <button type="button" onClick={dismiss} className="shrink-0 rounded px-2 text-xs font-medium underline">
        Got it
      </button>
    </div>
  );
}
